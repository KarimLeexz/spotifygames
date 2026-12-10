import type { ClientMsg, LobbyView, PublicPlayer } from '../../shared/protocol';
import { Avatar, IconCheck, IconCrown, IconRefresh, IconSpeaker, IconSpeakerX, IconTrend, IconX, useConfirm } from './ui';

function AudioMark({ p }: { p: PublicPlayer }) {
  if (!p.connected || !p.audio || p.audio === 'ok') return null;
  if (p.audio === 'off')
    return (
      <span class="tooltip tooltip-left" data-tip="Not playing here">
        <IconSpeaker class="size-4 text-base-content/50" />
        <span class="sr-only">Not playing here</span>
      </span>
    );
  const tip = p.audio === 'failed' ? "Can't hear: playback failed" : "Can't hear: no device";
  return (
    <span class="tooltip tooltip-left" data-tip={tip}>
      <IconSpeakerX class="size-4 text-warning" />
      <span class="sr-only">{tip}</span>
    </span>
  );
}

interface Props {
  view: LobbyView;
  isHost: boolean;
  send: (msg: ClientMsg) => boolean;
  /** Fetch your own library from Spotify again (bypassing the browser cache). */
  onReloadLibrary?: () => void;
  /** Open a player's top songs. */
  onShowTop?: (p: PublicPlayer) => void;
}

function statusLine(p: PublicPlayer, view: LobbyView): { text: string; cls?: string; busy?: boolean; ok?: boolean } {
  if (!p.connected) return { text: 'Offline', cls: 'text-warning' };
  const r = view.round;
  if (view.phase === 'voting' && r) {
    if (r.locked.includes(p.id)) return { text: 'Locked in', ok: true, cls: 'text-success' };
    if (r.voting.includes(p.id)) return { text: 'Choosing…', busy: true };
    return { text: 'Thinking…', busy: true };
  }
  if (view.phase === 'reveal' && r) {
    if (r.waitingFor.includes(p.id)) return { text: 'Looking at results…' };
    return { text: 'Ready', ok: true, cls: 'text-success' };
  }
  switch (p.library) {
    case 'loading':
      return {
        text: p.total ? `Loading ${p.loaded.toLocaleString()} / ${p.total.toLocaleString()}` : 'Loading library…',
        busy: true,
      };
    case 'uploading':
      return { text: `Uploading ${p.loaded.toLocaleString()} / ${p.total.toLocaleString()}`, busy: true };
    case 'ready':
      return {
        text: `${p.total.toLocaleString()} songs${p.skipped ? ` (≈${p.skipped.toLocaleString()} skipped)` : ''}`,
        cls: 'text-base-content/70',
      };
    case 'error':
      return { text: 'Library failed', cls: 'text-error' };
    default:
      return { text: 'Waiting for library…', busy: true };
  }
}

export function PlayerList({ view, isHost, send, onReloadLibrary, onShowTop }: Props) {
  const inGame = view.phase !== 'lobby';
  const players = inGame ? [...view.players].sort((a, b) => b.score - a.score) : view.players;
  const [confirmDialog, confirm] = useConfirm();
  const online = view.players.filter((p) => p.connected).length;

  const kick = async (p: PublicPlayer) => {
    const ok = await confirm({
      title: `Kick ${p.name}?`,
      text: 'They are removed from this lobby and cannot rejoin it.',
      confirmLabel: 'Kick',
      danger: true,
    });
    if (ok) send({ t: 'kick', id: p.id });
  };

  return (
    <section class="card bg-base-100 shadow-surface">
      <div class="card-body gap-2 p-4">
        <div class="flex items-center justify-between">
          <h2 class="type-wide text-lg">Players</h2>
          <span class="flex items-center gap-1.5 text-xs text-base-content/70">
            <span class="status status-success" /> {online} online
          </span>
        </div>
        <ul class="-mx-2 flex flex-col divide-y divide-base-content/5">
          {players.map((p) => {
            const s = statusLine(p, view);
            const host = p.id === view.hostId;
            const you = p.id === view.you;
            const busyLoading = (p.library === 'loading' || p.library === 'uploading') && p.total > 0 && p.connected && !inGame;
            return (
              <li key={p.id} class={`group flex items-center gap-3 rounded-box px-2 py-2 ${you ? 'border-transparent bg-base-200' : ''}`}>
                <div class="indicator shrink-0">
                  {host && (
                    <span class="indicator-item indicator-start tooltip tooltip-right" data-tip="Host">
                      <span class="badge badge-secondary badge-xs px-0.5">
                        <IconCrown class="size-3" />
                      </span>
                    </span>
                  )}
                  <Avatar name={p.name} src={p.avatar} online={p.connected} dim={!p.connected} />
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1 font-medium">
                    <span class="truncate">{p.name}</span>
                    {you && <span class="text-xs font-normal text-base-content/70">(you)</span>}
                  </div>
                  <div class={`flex items-center gap-1 text-xs ${s.cls ?? 'text-base-content/70'}`}>
                    {s.busy && <span class="loading loading-dots loading-xs" />}
                    {s.ok && <IconCheck class="size-3.5" />}
                    <span class="truncate" title={s.text}>
                      {s.text}
                    </span>
                  </div>
                  {busyLoading && <progress class="progress progress-primary mt-1.5 h-1" value={p.loaded} max={p.total} />}
                  {p.library === 'loading' && p.connected && !inGame && p.stage && (
                    <div class={`truncate text-xs ${p.stage.startsWith('Spotify rate limit') ? 'text-warning' : 'text-base-content/70'}`} title={p.stage}>
                      {p.stage}
                    </div>
                  )}
                </div>
                <AudioMark p={p} />
                {inGame && <span class="type-wide min-w-8 text-right text-lg tabular-nums">{p.score}</span>}
                {onReloadLibrary && you && !inGame && (p.library === 'ready' || p.library === 'error') && (
                  <div class="tooltip tooltip-left" data-tip="Reload from Spotify">
                    <button class="btn btn-ghost btn-xs btn-circle opacity-50 hover:opacity-100" aria-label="Reload library from Spotify" onClick={onReloadLibrary}>
                      <IconRefresh class="size-4" />
                    </button>
                  </div>
                )}
                {onShowTop && !inGame && p.library === 'ready' && (
                  <div class="tooltip tooltip-left" data-tip={`Top songs of ${p.name}`}>
                    <button
                      class="btn btn-ghost btn-xs btn-circle opacity-50 hover:opacity-100"
                      aria-label={`Top songs of ${p.name}`}
                      onClick={() => onShowTop(p)}
                    >
                      <IconTrend class="size-4" />
                    </button>
                  </div>
                )}
                {isHost && !you && (
                  <div class="tooltip tooltip-left" data-tip={`Kick ${p.name}`}>
                    <button class="btn btn-ghost btn-xs btn-circle opacity-0 group-hover:opacity-60 hover:opacity-100 focus-visible:opacity-100" aria-label={`Kick ${p.name}`} onClick={() => void kick(p)}>
                      <IconX class="size-4" />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {confirmDialog}
    </section>
  );
}
