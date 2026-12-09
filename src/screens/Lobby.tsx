import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { LobbyView, TopTrack } from '../../shared/protocol';
import { TopSongsDialog } from '../components/TopSongsDebug';
import { navigate, openLobby } from '../app';
import { PlayerList } from '../components/PlayerList';
import { PlaybackCard, usePlayback } from '../components/Playback';
import { FinishedPanel, LobbyPanel, RevealPanel, VotingPanel } from '../components/GamePanels';
import { CopyButton, useToast } from '../components/ui';
import { APP_URL } from '../env';
import { LobbyClient, randomLobbyCode, type ConnStatus } from '../net/lobbyClient';
import { setRateLimitListener } from '../spotify/api';
import { appLabel, getAppChoice } from '../spotify/apps';
import { fetchLibrary, type Library, type LogFn, type Profile } from '../spotify/library';
import { playerIdentity } from '../storage';

let cachedLibrary: { userId: string; lib: Library } | null = null;
const CHUNK = 400;

interface Props {
  code: string;
  create: boolean;
  profile: Profile;
}

export function LobbyScreen({ code, create, profile }: Props) {
  const toast = useToast();
  const [view, setView] = useState<LobbyView | null>(null);
  const [conn, setConn] = useState<ConnStatus>('connecting');
  const [libError, setLibError] = useState<string | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const [topView, setTopView] = useState<{ id: string; tracks?: TopTrack[] } | null>(null);
  const clientRef = useRef<LobbyClient | null>(null);
  const uploading = useRef(false);
  const runRef = useRef(0);
  const infoSent = useRef(false);

  /** Logs to the browser console and to the server (Cloudflare logs). */
  const clientLog = useCallback<LogFn>((level, msg, data) => {
    const fn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
    fn(`[whose-song] ${msg}`, data ?? '');
    clientRef.current?.send({ t: 'log', level, msg, data });
  }, []);

  const playback = usePlayback(clientLog);
  const playbackRef = useRef(playback);
  playbackRef.current = playback;

  // ── connection ──
  useEffect(() => {
    const client = new LobbyClient(code, playerIdentity(), { name: profile.name, avatar: profile.avatar }, create, {
      onState: (s) => {
        setClockOffset(s.serverNow - Date.now());
        setView(s);
        if (!infoSent.current) {
          infoSent.current = true;
          clientLog('info', 'client info', {
            userAgent: navigator.userAgent,
            language: navigator.language,
            app: appLabel(getAppChoice()),
            spotifyUser: profile.id,
          });
        }
      },
      onPlay: (_round, trackId) => void playbackRef.current.play(trackId),
      onTopTracks: (id, tracks) => setTopView((cur) => (cur?.id === id ? { id, tracks } : cur)),
      onError: (errCode, message, fatal) => {
        console.warn(`[whose-song] server error ${errCode}: ${message}`);
        if (errCode === 'code_taken') {
          openLobby(randomLobbyCode(), true);
          return;
        }
        toast(message, fatal ? 'error' : 'warning');
        if (fatal) navigate('./');
      },
      onStatus: (status) => {
        if (status !== 'open') console.info(`[whose-song] connection ${status}`);
        else infoSent.current = false;
        setConn(status);
      },
    });
    clientRef.current = client;
    return () => client.stop();
  }, [code]);

  const send = useCallback<LobbyClient['send']>((msg) => clientRef.current?.send(msg) ?? false, []);
  const me = view?.players.find((p) => p.id === view.you);

  // ── library upload ──
  const syncLibrary = useCallback(async () => {
    const client = clientRef.current;
    if (!client || uploading.current) return;
    uploading.current = true;
    const run = ++runRef.current;
    let failed = false;
    // Progress callbacks of still-running requests must be ignored once this run failed.
    const alive = () => run === runRef.current && !failed;
    setLibError(null);
    let last = 0;
    let lastLoaded = 0;
    let lastTotal = 0;
    try {
      let lib = cachedLibrary?.userId === profile.id ? cachedLibrary.lib : null;
      if (!lib) {
        client.send({ t: 'lib_progress', loaded: 0, total: 0, stage: 'Starting' });
        setRateLimitListener((seconds) => {
          if (!alive()) return;
          clientLog('warn', 'spotify rate limit', { waitS: seconds, loaded: lastLoaded, total: lastTotal });
          client.send({ t: 'lib_progress', loaded: lastLoaded, total: lastTotal, stage: `Spotify rate limit – waiting ${seconds} s` });
        });
        lib = await fetchLibrary(
          profile,
          (loaded, total, stage) => {
            if (!alive()) return;
            lastLoaded = loaded;
            lastTotal = total;
            const now = Date.now();
            if (now - last > 400) {
              last = now;
              client.send({ t: 'lib_progress', loaded, total, stage });
            }
          },
          clientLog,
        );
        cachedLibrary = { userId: profile.id, lib };
        if (lib.skipped > 0) toast(`About ${lib.skipped} of your songs could not be loaded from Spotify (skipped).`, 'warning');
      }
      const epoch = client.epoch;
      if (!client.isOpen) return;
      client.send({ t: 'lib_begin', sources: lib.sources, kinds: lib.kinds, total: lib.tracks.length, skipped: lib.skipped });
      for (let i = 0; i < lib.tracks.length; i += CHUNK) {
        if (client.epoch !== epoch) {
          clientLog('warn', 'upload interrupted by reconnect', { sent: i, total: lib.tracks.length });
          return; // reconnected mid-upload: the effect will retry
        }
        client.send({ t: 'lib_chunk', tracks: lib.tracks.slice(i, i + CHUNK) });
      }
      client.send({ t: 'lib_end' });
    } catch (err) {
      failed = true;
      const message = (err as Error).message || 'Could not load your Spotify library';
      clientLog('error', 'library load failed', { error: message, loaded: lastLoaded, total: lastTotal });
      setLibError(message);
      client.send({ t: 'lib_error', message });
      toast(`Library: ${message}`, 'error');
    } finally {
      setRateLimitListener(null);
      uploading.current = false;
    }
  }, [profile]);

  useEffect(() => {
    if (conn === 'open' && me?.library === 'none' && !libError) void syncLibrary();
  }, [conn, me?.library, libError, syncLibrary]);

  const retryLibrary = () => {
    clientLog('info', 'library retry clicked');
    cachedLibrary = null;
    setLibError(null);
    void syncLibrary();
  };

  // ── render ──
  const inviteUrl = `${APP_URL}?lobby=${code}`;
  const isHost = view?.hostId === view?.you;
  const leave = () => {
    send({ t: 'leave' });
    clientRef.current?.stop();
    navigate('./');
  };

  const panel = useMemo(() => {
    if (!view || !me) return null;
    switch (view.phase) {
      case 'lobby':
        return <LobbyPanel view={view} isHost={isHost} send={send} />;
      case 'voting':
        return <VotingPanel view={view} isHost={isHost} send={send} clockOffset={clockOffset} />;
      case 'reveal':
        return <RevealPanel view={view} isHost={isHost} send={send} />;
      case 'finished':
        return <FinishedPanel view={view} isHost={isHost} send={send} />;
    }
  }, [view, me, isHost, clockOffset]);

  if (!view) {
    return (
      <div class="flex flex-col gap-4" aria-busy="true">
        <div class="skeleton h-20 w-full" />
        <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div class="skeleton h-96" />
          <div class="skeleton h-64" />
        </div>
        <p class="flex items-center justify-center gap-2 text-sm text-base-content/60">
          <span class="loading loading-dots loading-sm" />
          {conn === 'reconnecting' ? 'Reconnecting…' : 'Joining lobby…'}
        </p>
      </div>
    );
  }

  const phaseLabel =
    view.phase === 'lobby'
      ? 'Waiting room'
      : view.phase === 'finished'
        ? 'Game over'
        : `Round ${view.round?.number ?? view.roundsPlayed}${view.settings.mode === 'rounds' ? ` / ${view.settings.rounds}` : ''}`;

  return (
    <div class="flex flex-col gap-4">
      <LobbyHeader code={code} inviteUrl={inviteUrl} phaseLabel={phaseLabel} connected={conn === 'open'} onLeave={leave} />

      <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section class="min-w-0">{panel}</section>
        <aside class="flex flex-col gap-4">
          <PlayerList
            view={view}
            isHost={isHost}
            send={send}
            onShowTop={(p) => {
              setTopView({ id: p.id });
              send({ t: 'peek_top', id: p.id });
            }}
          />
          <PlaybackCard
            playback={playback}
            currentTrackId={view.phase === 'voting' || view.phase === 'reveal' ? view.round?.track.id : undefined}
          />
          {(me?.library === 'error' || libError) && (
            <div role="alert" class="alert alert-error alert-soft flex-col items-start text-sm">
              <span>Your library could not be loaded{libError ? `: ${libError}` : '.'}</span>
              <button class="btn btn-sm" onClick={retryLibrary}>
                Retry
              </button>
            </div>
          )}
        </aside>
      </div>
      {topView && view.phase === 'lobby' && view.players.some((p) => p.id === topView.id) && (
        <TopSongsDialog
          key={topView.id}
          player={view.players.find((p) => p.id === topView.id)!}
          tracks={topView.tracks}
          onClose={() => setTopView(null)}
        />
      )}
    </div>
  );
}

export function LobbyHeader({
  code,
  inviteUrl,
  phaseLabel,
  connected,
  onLeave,
}: {
  code: string;
  inviteUrl: string;
  phaseLabel: string;
  connected: boolean;
  onLeave: () => void;
}) {
  return (
    <div class="card card-border bg-base-100">
      <div class="card-body flex-col gap-3 py-4 sm:flex-row sm:flex-wrap sm:items-center">
        <div class="flex items-center gap-3">
          <span class="text-xs font-semibold tracking-wider text-base-content/60 uppercase">Lobby</span>
          <div class="flex gap-1" aria-label={`Lobby code ${code}`}>
            {code.split('').map((c, i) => (
              <kbd key={i} class="kbd kbd-lg font-mono">
                {c}
              </kbd>
            ))}
          </div>
          <CopyButton text={inviteUrl} label="Copy invite link" class="btn btn-sm btn-soft" />
        </div>
        <div class="hidden flex-1 sm:block" />
        <div class="flex items-center gap-2">
          <span class="badge badge-soft">{phaseLabel}</span>
          {connected ? (
            <span class="tooltip tooltip-bottom" data-tip="Connected">
              <span class="status status-success" />
            </span>
          ) : (
            <span class="badge badge-warning badge-soft">
              <span class="loading loading-spinner loading-xs" /> Reconnecting
            </span>
          )}
          <button class="btn btn-sm btn-ghost" onClick={onLeave}>
            Leave
          </button>
        </div>
      </div>
    </div>
  );
}
