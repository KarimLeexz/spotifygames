import type { ClientMsg, LobbyView, PublicPlayer } from '../../shared/protocol';
import { Avatar, IconCheck, IconCrown, IconX } from './ui';

interface Props {
  view: LobbyView;
  isHost: boolean;
  send: (msg: ClientMsg) => boolean;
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
    case 'loading': {
      const count = p.total ? `${p.loaded.toLocaleString()} / ${p.total.toLocaleString()}` : '';
      const rateLimited = p.stage?.startsWith('Spotify rate limit');
      return {
        text: [rateLimited ? '' : 'Loading', count, p.stage].filter(Boolean).join(' · ') || 'Loading library…',
        busy: true,
        cls: rateLimited ? 'text-warning' : undefined,
      };
    }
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

export function PlayerList({ view, isHost, send }: Props) {
  const inGame = view.phase !== 'lobby';
  const players = inGame ? [...view.players].sort((a, b) => b.score - a.score) : view.players;

  const kick = (p: PublicPlayer) => {
    if (confirm(`Kick ${p.name} from the lobby?`)) send({ t: 'kick', id: p.id });
  };

  return (
    <div class="card bg-base-100 shadow-sm">
      <div class="card-body gap-2 p-4">
        <h3 class="font-semibold">
          Players <span class="text-base-content/50">({view.players.length})</span>
        </h3>
        <ul class="flex flex-col gap-1">
          {players.map((p) => {
            const s = statusLine(p, view);
            const host = p.id === view.hostId;
            const you = p.id === view.you;
            return (
              <li key={p.id} class={`group flex items-center gap-3 rounded-box p-1.5 ${you ? 'bg-base-200' : ''}`}>
                <Avatar name={p.name} src={p.avatar} dim={!p.connected} />
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1 font-medium">
                    <span class="truncate">{p.name}</span>
                    {host && (
                      <span title="Host" class="text-warning">
                        <IconCrown class="size-4" />
                      </span>
                    )}
                    {you && <span class="text-xs text-base-content/50">(you)</span>}
                  </div>
                  <div class={`flex items-center gap-1 text-xs ${s.cls ?? 'text-base-content/60'}`}>
                    {s.busy && <span class="loading loading-dots loading-xs" />}
                    {s.ok && <IconCheck class="size-3.5" />}
                    <span class="truncate">{s.text}</span>
                  </div>
                </div>
                {inGame && <span class="badge badge-neutral font-mono">{p.score}</span>}
                {isHost && !you && (
                  <button
                    class="btn btn-ghost btn-xs btn-circle opacity-60 hover:opacity-100"
                    title={`Kick ${p.name}`}
                    onClick={() => kick(p)}
                  >
                    <IconX class="size-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
