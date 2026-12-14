import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { isLabelChoice, type LabelChoice, type LobbyView, type TopTrack } from '../../shared/protocol';
import { TopSongsDialog } from '../components/TopSongsDebug';
import { navigate, openLobby } from '../app';
import { ChatCard } from '../components/Chat';
import { PlayerList } from '../components/PlayerList';
import { PlaybackCard, usePlayback } from '../components/Playback';
import { FinishedPanel, LobbyPanel, RevealPanel, VotingPanel } from '../components/GamePanels';
import { useLobbyBar } from '../components/LobbyBar';
import { useToast } from '../components/ui';
import { APP_URL } from '../env';
import { LobbyClient, randomLobbyCode, type ConnStatus } from '../net/lobbyClient';
import { setRateLimitListener, SpotifyError } from '../spotify/api';
import { appLabel, getAppChoice } from '../spotify/apps';
import { fetchLibrary, NotRegisteredError, type Library, type LogFn, type Profile } from '../spotify/library';
import { clearCachedLibrary, loadCachedLibrary, saveCachedLibrary } from '../spotify/libraryCache';
import { load, playerIdentity, save } from '../storage';

let cachedLibrary: { userId: string; lib: Library } | null = null;
const CHUNK = 400;

interface Props {
  code: string;
  create: boolean;
  profile: Profile;
}

/** What went wrong with the library, in words a player can act on. Details go to the log. */
function libraryErrorText(err: unknown): string {
  if (err instanceof NotRegisteredError) return err.message;
  if (err instanceof SpotifyError) {
    if (err.status === 0) return "Couldn't reach Spotify. Check your connection.";
    if (err.status === 401) return 'Your Spotify login expired. Reconnect Spotify.';
    if (err.status === 403) return "Spotify didn't allow access to your library.";
    if (err.status === 429) return 'Spotify is busy right now. Try again in a minute.';
    if (err.status >= 500) return 'Spotify is having problems. Try again in a minute.';
  }
  return "Couldn't load your songs from Spotify.";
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
    fn(`[side-eye] ${msg}`, data ?? '');
    clientRef.current?.send({ t: 'log', level, msg, data });
  }, []);

  const playback = usePlayback(clientLog);
  const playbackRef = useRef(playback);
  playbackRef.current = playback;

  // ── connection ──
  useEffect(() => {
    const client = new LobbyClient(code, playerIdentity(), { name: load<string>('sg.name') || profile.name, avatar: profile.avatar }, create, {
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
        console.warn(`[side-eye] server error ${errCode}: ${message}`);
        if (errCode === 'code_taken') {
          openLobby(randomLobbyCode(), true);
          return;
        }
        toast(message, fatal ? 'error' : 'warning');
        if (fatal) navigate('./');
      },
      onStatus: (status) => {
        if (status !== 'open') console.info(`[side-eye] connection ${status}`);
        else infoSent.current = false;
        setConn(status);
      },
    });
    clientRef.current = client;
    return () => client.stop();
  }, [code]);

  const send = useCallback<LobbyClient['send']>((msg) => clientRef.current?.send(msg) ?? false, []);

  // Your label choice is remembered in this browser and sent again after every (re)connect.
  const [myLabel, setMyLabel] = useState<LabelChoice | null>(() => {
    const l = load<LabelChoice>('sg.label');
    return isLabelChoice(l) ? l : null;
  });
  useEffect(() => {
    if (conn === 'open' && myLabel) send({ t: 'label', label: myLabel });
  }, [conn, myLabel]);
  // A changed name is remembered too, so new lobbies use it instead of the Spotify name.
  const rename = (name: string) => {
    save('sg.name', name);
    send({ t: 'rename', name });
  };

  const chooseLabel = (label: LabelChoice) => {
    save('sg.label', label);
    setMyLabel(label);
  };

  // Tell everyone whether we hear the songs (again after every reconnect).
  useEffect(() => {
    if (conn === 'open') send({ t: 'audio', status: playback.status });
  }, [conn, playback.status]);
  const me = view?.players.find((p) => p.id === view.you);

  // Someone else was host and left: say so, since the controls appear without warning.
  const prevHost = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!view) return;
    if (prevHost.current && prevHost.current !== view.hostId && view.hostId === view.you) toast("You're the host now.", 'info');
    prevHost.current = view.hostId;
  }, [view?.hostId]);

  // ── library upload ──
  const syncLibrary = useCallback(async (fresh = false) => {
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
      if (!lib && !fresh) {
        const stored = await loadCachedLibrary(profile.id);
        if (stored) {
          lib = stored.lib;
          cachedLibrary = { userId: profile.id, lib };
          clientLog('info', 'library from browser cache', { tracks: lib.tracks.length, ageMin: Math.round(stored.ageMs / 60_000) });
        }
      }
      if (!lib) {
        client.send({ t: 'lib_progress', loaded: 0, total: 0, stage: 'Starting', fresh });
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
        void saveCachedLibrary(profile.id, lib);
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
      const detail = (err as Error).message || String(err);
      const message = libraryErrorText(err);
      clientLog('error', 'library load failed', { error: detail, status: (err as SpotifyError).status, loaded: lastLoaded, total: lastTotal });
      setLibError(message);
      client.send({ t: 'lib_error', message });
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

  const reloadLibrary = () => {
    if (uploading.current) return;
    clientLog('info', 'library reload clicked');
    cachedLibrary = null;
    void clearCachedLibrary(profile.id);
    setLibError(null);
    void syncLibrary(true);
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

  const phaseLabel = !view
    ? undefined
    : view.phase === 'lobby'
      ? 'Waiting room'
      : view.phase === 'finished'
        ? 'Game over'
        : `Round ${view.round?.number ?? view.roundsPlayed}${view.settings.mode === 'rounds' ? ` / ${view.settings.rounds}` : ''}`;
  useLobbyBar({ code, inviteUrl, phaseLabel, conn, inGame: view?.phase === 'voting' || view?.phase === 'reveal', players: view?.players.map((p) => ({ name: p.name, label: p.label })) ?? [], onLeave: leave, onRetry: () => clientRef.current?.retryNow() });

  if (!view) {
    return (
      <div class="flex flex-col gap-4" aria-busy="true">
        <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div class="skeleton h-96" />
          <div class="skeleton h-64" />
        </div>
        <p class="flex items-center justify-center gap-2 text-sm text-base-content/70">
          <span class="loading loading-dots loading-sm" />
          {conn === 'offline' ? 'Offline. Trying again…' : conn === 'reconnecting' ? 'Reconnecting…' : 'Joining lobby…'}
        </p>
      </div>
    );
  }

  // Said once per phase change, for screen readers; the screen itself shows it anyway.
  const announcement =
    view.phase === 'voting'
      ? `Round ${view.round?.number}. Who has this song saved?`
      : view.phase === 'reveal'
        ? `Round ${view.round?.number} results`
        : view.phase === 'finished'
          ? 'Game over'
          : '';

  return (
    <div class="flex flex-col gap-6">
      <h1 class="sr-only">Lobby {code}</h1>
      <p class="sr-only" aria-live="polite">
        {announcement}
      </p>
      <div class="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section class="flex min-w-0 flex-col gap-4">
          {(me?.library === 'error' || libError) && (
            <div role="alert" class="alert alert-error alert-soft">
              <span>
                <span class="font-medium">Your library couldn't be loaded.</span> {libError}
              </span>
              <button class="btn btn-sm" onClick={retryLibrary}>
                Retry
              </button>
            </div>
          )}
          {panel}
        </section>
        {/* On desktop the column sticks and the chat takes what is left, so the playback card stays on screen. */}
        <aside class="flex min-w-0 flex-col gap-3 lg:sticky lg:top-24 lg:h-[calc(100dvh-7.5rem)] lg:self-start">
          <PlayerList
            view={view}
            isHost={isHost}
            send={send}
            onReloadLibrary={reloadLibrary}
            onChooseLabel={chooseLabel}
            onRename={rename}
            class="lg:min-h-0"
            onShowTop={(p) => {
              setTopView({ id: p.id });
              send({ t: 'peek_top', id: p.id });
            }}
          />
          <ChatCard
            chat={view.chat}
            you={view.you}
            onSend={(text) => send({ t: 'chat', text })}
            class="h-64 shrink-0 lg:h-auto lg:min-h-52 lg:flex-1 lg:shrink"
          />
          <PlaybackCard
            playback={playback}
            currentTrackId={view.phase === 'voting' || view.phase === 'reveal' ? view.round?.track.id : undefined}
          />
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
