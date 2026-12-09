import type { ClientMsg, LobbyView, PublicPlayer } from '../../shared/protocol';
import { Avatar, IconCheck, IconCrown, IconX, useConfirm } from './ui';

interface Props {
  view: LobbyView;
  isHost: boolean;
  send: (msg: ClientMsg) => boolean;
  /** Temporary debug: open a player's top songs. */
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
        cls: 'text-base-content/60',
      };
    case 'error':
      return { text: 'Library failed', cls: 'text-error' };
    default:
      return { text: 'Waiting for library…', busy: true };
  }
}

export function PlayerList({ view, isHost, send, onShowTop }: Props) {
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
    <div class="card card-border bg-base-100">
      <div class="card-body gap-1 p-4">
        <div class="flex items-center justify-between">
          <h3 class="card-title text-base">Players</h3>
          <span class="badge badge-ghost badge-sm">
            <span class="status status-success" /> {online} online
          </span>
        </div>
        <ul class="list -mx-2">
          {players.map((p) => {
            const s = statusLine(p, view);
            const host = p.id === view.hostId;
            const you = p.id === view.you;
            const busyLoading = (p.library === 'loading' || p.library === 'uploading') && p.total > 0 && p.connected && !inGame;
            return (
              <li key={p.id} class={`list-row items-center px-2 py-2 ${you ? 'bg-base-200' : ''}`}>
                <div class="indicator">
                  {host && (
                    <span class="indicator-item indicator-start tooltip tooltip-right" data-tip="Host">
                      <span class="badge badge-warning badge-xs px-0.5">
                        <IconCrown class="size-3" />
                      </span>
                    </span>
                  )}
                  <Avatar name={p.name} src={p.avatar} online={p.connected} dim={!p.connected} />
                </div>
                <div class="min-w-0">
                  <div class="flex items-center gap-1 font-medium">
                    <span class="truncate">{p.name}</span>
                    {you && <span class="text-xs text-base-content/50">(you)</span>}
                  </div>
                  <div class={`flex items-center gap-1 text-xs ${s.cls ?? 'text-base-content/60'}`}>
                    {s.busy && <span class="loading loading-dots loading-xs" />}
                    {s.ok && <IconCheck class="size-3.5" />}
                    <span class="truncate" title={s.text}>
                      {s.text}
                    </span>
                  </div>
                  {busyLoading && <progress class="progress mt-1 h-1" value={p.loaded} max={p.total} />}
                  {p.library === 'loading' && p.connected && !inGame && p.stage && (
                    <div class={`truncate text-xs ${p.stage.startsWith('Spotify rate limit') ? 'text-warning' : 'text-base-content/50'}`} title={p.stage}>
                      {p.stage}
                    </div>
                  )}
                </div>
                {inGame && <span class="badge badge-neutral font-mono">{p.score}</span>}
                {onShowTop && !inGame && p.library === 'ready' && (
                  <div class="tooltip tooltip-left" data-tip={`Top songs of ${p.name}`}>
                    <button
                      class="btn btn-ghost btn-xs btn-circle opacity-50 hover:opacity-100"
                      aria-label={`Top songs of ${p.name}`}
                      onClick={() => onShowTop(p)}
                    >
                      <IconCrown class="size-4" />
                    </button>
                  </div>
                )}
                {isHost && !you && (
                  <div class="tooltip tooltip-left" data-tip={`Kick ${p.name}`}>
                    <button class="btn btn-ghost btn-xs btn-circle opacity-50 hover:opacity-100" aria-label={`Kick ${p.name}`} onClick={() => void kick(p)}>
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
    </div>
  );
}
