import { useState } from 'preact/hooks';
import { NAME_MAX_LEN, type ClientMsg, type LobbyView, type PublicPlayer } from '../../shared/protocol';
import { CoverAvatar, PlayerRecord } from './PlayerCover';
import { playerLabel, IconEdit, IconCheck, IconCrown, IconRefresh, IconSpeaker, IconSpeakerX, IconTrend, IconX, useConfirm } from './ui';

/** Keep inline renaming available during a game, when covers are locked. */
function InGameName({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  if (!editing)
    return (
      <button
        type="button"
        class="truncate rounded-sm text-left underline decoration-base-content/20 decoration-dotted underline-offset-4 hover:decoration-base-content/60 focus-visible:outline-2 focus-visible:outline-primary"
        title="Change your name"
        onClick={() => setEditing(true)}
      >
        {name}
      </button>
    );
  const done = (input: HTMLInputElement, save: boolean) => {
    const v = input.value.replace(/\s+/g, ' ').trim();
    setEditing(false);
    if (save && v && v !== name) onRename(v);
  };
  return (
    <input
      class="input input-xs w-full min-w-0 font-medium"
      aria-label="Your name"
      defaultValue={name}
      maxLength={NAME_MAX_LEN}
      ref={(el) => {
        if (el && document.activeElement !== el) {
          el.focus();
          el.select();
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.isComposing) e.currentTarget.blur();
        else if (e.key === 'Escape') {
          e.currentTarget.dataset.cancel = '1';
          e.currentTarget.blur();
        }
      }}
      onBlur={(e) => done(e.currentTarget, !e.currentTarget.dataset.cancel)}
    />
  );
}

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
  /** Edit your display name and cover in the lobby. */
  onEditCover?: (target: 'cover' | 'name') => void;
  /** Open a player's top songs. */
  onShowTop?: (p: PublicPlayer) => void;
  /** Change your own name. */
  onRename?: (name: string) => void;
  class?: string;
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

export function PlayerList({ view, isHost, send, onReloadLibrary, onEditCover, onShowTop, onRename, class: cls = '' }: Props) {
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
    <section class={`card bg-base-100 shadow-surface ${inGame ? '' : 'lobby-players'} ${cls}`}>
      <div class={`card-body min-h-0 gap-2 p-4 ${inGame ? '' : 'pb-2 sm:px-6 sm:pt-5'}`}>
        <div class="flex items-center gap-3">
          <h2 class="type-wide text-lg">Players</h2>
          <span class={`flex items-center gap-1.5 text-xs text-base-content/70 ${inGame ? 'ml-auto' : ''}`}>
            <span class="status status-success" /> {online} online
          </span>
        </div>
        <ul class={inGame ? '-mx-2 flex min-h-0 flex-col divide-y divide-base-content/5 overflow-y-auto' : 'lobby-roster'}>
          {players.map((p, index) => {
            const s = statusLine(p, view);
            const host = p.id === view.hostId;
            const you = p.id === view.you;
            const rateLimited = p.stage?.startsWith('Spotify rate limit');
            const busyLoading = (p.library === 'loading' || p.library === 'uploading') && p.total > 0 && p.connected && !inGame;
            const art = inGame ? (
              <CoverAvatar player={p} size="size-9" />
            ) : (
              <PlayerRecord player={p} index={index} label={playerLabel(p.name, view.players)} />
            );
            return (
              <li key={p.id} class={`group flex min-w-0 items-center ${inGame
                ? `gap-3 rounded-box px-2 py-1.5 ${you ? 'border-transparent bg-base-200' : ''}`
                : 'gap-2'}`}>
                <div class={`indicator shrink-0 ${!inGame ? 'mr-2' : ''} ${!p.connected ? 'opacity-55' : ''}`}>
                  {inGame && (
                    <span class={`indicator-item status size-2 ring-2 ring-base-100 ${p.connected ? 'status-success' : 'status-neutral'}`} />
                  )}
                  {host && (
                    <span class="indicator-item indicator-start tooltip tooltip-right" data-tip="Host">
                      <span class="badge badge-secondary badge-xs px-0.5">
                        <IconCrown class="size-3" /><span class="sr-only">Host</span>
                      </span>
                    </span>
                  )}
                  {you && onEditCover && !inGame ? (
                    <button type="button" class="grid cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4" aria-label="Edit your cover" title="Edit your cover" aria-haspopup="dialog" onClick={() => onEditCover('cover')}>
                      {art}
                    </button>
                  ) : art}
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5 font-medium">
                    {!inGame && <span class={`status size-1.5 shrink-0 ${p.connected ? 'status-success' : 'status-neutral'}`} />}
                    {you && !inGame && onEditCover ? (
                      <button
                        type="button"
                        class="inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-sm text-left hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
                        aria-haspopup="dialog"
                        title="Edit your name and cover"
                        onClick={() => onEditCover('name')}
                      >
                        <span class="truncate">{p.name}</span>
                        <IconEdit class="size-3.5 shrink-0 text-primary" />
                      </button>
                    ) : you && onRename ? <InGameName name={p.name} onRename={onRename} /> : <span title={p.name} class="truncate">{p.name}</span>}
                    {you && <span class="text-xs font-normal text-base-content/70">(you)</span>}
                  </div>
                  <div class={`flex items-center gap-1 text-xs ${s.cls ?? 'text-base-content/70'}`}>
                    {s.busy && !busyLoading && <span class="loading loading-dots loading-xs" />}
                    {s.ok && <IconCheck class="size-3.5" />}
                    <span class="truncate" title={s.text}>
                      {s.text}
                    </span>
                  </div>
                  {busyLoading && <progress class="progress progress-primary mt-1.5 h-1" value={p.loaded} max={p.total} />}
                  {p.library === 'loading' && p.connected && !inGame && p.stage && (
                    <div class={`text-xs ${rateLimited ? 'text-balance text-warning' : 'truncate text-base-content/70'}`} title={p.stage}>
                      {p.stage}
                    </div>
                  )}
                </div>
                <div class={inGame ? 'contents' : 'flex shrink-0 flex-col items-center gap-1'}>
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
                      <button class={`btn btn-ghost btn-xs btn-circle group-hover:opacity-80 hover:opacity-100 focus-visible:opacity-100 ${inGame ? 'opacity-0' : 'opacity-50'}`} aria-label={`Kick ${p.name}`} onClick={() => void kick(p)}>
                        <IconX class="size-4" />
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      {confirmDialog}
    </section>
  );
}
