import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { LABEL_PATTERN_COUNT, NAME_MAX_LEN, type ClientMsg, type LabelChoice, type LobbyView, type PublicPlayer } from '../../shared/protocol';
import { Avatar, IconCheck, IconCrown, IconRefresh, IconSpeaker, IconSpeakerX, IconTrend, IconX, LABEL_HUES, useConfirm, usePlayerLabel } from './ui';

/** Your own avatar opens a small picker for your label's colour and, without a photo, its pattern. */
function LabelPicker({ player, onChoose, children }: { player: PublicPlayer; onChoose: (l: LabelChoice) => void; children: ComponentChildren }) {
  const current = usePlayerLabel(player.name);
  const hue = Math.max(0, LABEL_HUES.indexOf(current.hue));
  const photo = !!player.avatar;
  const swatch = 'player-label size-8 rounded-full transition-transform hover:scale-110 aria-pressed:ring-2 aria-pressed:ring-base-content aria-pressed:ring-offset-2 aria-pressed:ring-offset-base-100';
  return (
    <div class="dropdown">
      <div
        tabIndex={0}
        role="button"
        aria-label="Choose your color"
        title="Choose your color"
        class="cursor-pointer rounded-full transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
      >
        {children}
      </div>
      <div tabIndex={0} class="dropdown-content z-30 mt-3 w-56 rounded-box border border-base-300 bg-base-100 p-4 shadow-xl">
        <p class="mb-2 text-sm font-medium">Your color</p>
        <div class="grid grid-cols-5 gap-2.5">
          {LABEL_HUES.map((h, i) => (
            <button
              key={h}
              type="button"
              class={`${swatch} ${photo ? '' : `pat-${current.pattern}`}`}
              style={`--pl-h:${h}`}
              aria-label={`Color ${i + 1}`}
              aria-pressed={i === hue}
              onClick={() => onChoose({ hue: i, pattern: current.pattern })}
            />
          ))}
        </div>
        {!photo && (
          <>
            <p class="mt-4 mb-2 text-sm font-medium">Pattern</p>
            <div class="grid grid-cols-5 gap-2.5">
              {Array.from({ length: LABEL_PATTERN_COUNT }, (_, n) => (
                <button
                  key={n}
                  type="button"
                  class={`${swatch} pat-${n}`}
                  style={`--pl-h:${current.hue}`}
                  aria-label={`Pattern ${n + 1}`}
                  aria-pressed={n === current.pattern}
                  onClick={() => onChoose({ hue, pattern: n })}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Your own name: click to edit, Enter saves, Escape cancels. */
function OwnName({ name, onRename }: { name: string; onRename: (name: string) => void }) {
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
  /** Pick your own label colour and pattern (lobby only). */
  onChooseLabel?: (label: LabelChoice) => void;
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

export function PlayerList({ view, isHost, send, onReloadLibrary, onChooseLabel, onShowTop, onRename, class: cls = '' }: Props) {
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
    <section class={`card bg-base-100 shadow-surface ${cls}`}>
      <div class="card-body min-h-0 gap-2 p-4">
        <div class="flex items-center justify-between">
          <h2 class="type-wide text-lg">Players</h2>
          <span class="flex items-center gap-1.5 text-xs text-base-content/70">
            <span class="status status-success" /> {online} online
          </span>
        </div>
        <ul class="-mx-2 flex min-h-0 flex-col divide-y divide-base-content/5 overflow-y-auto">
          {players.map((p) => {
            const s = statusLine(p, view);
            const host = p.id === view.hostId;
            const you = p.id === view.you;
            const busyLoading = (p.library === 'loading' || p.library === 'uploading') && p.total > 0 && p.connected && !inGame;
            return (
              <li key={p.id} class={`group flex items-center gap-3 rounded-box px-2 py-1.5 ${you ? 'border-transparent bg-base-200' : ''}`}>
                <div class="indicator shrink-0">
                  {host && (
                    <span class="indicator-item indicator-start tooltip tooltip-right" data-tip="Host">
                      <span class="badge badge-secondary badge-xs px-0.5">
                        <IconCrown class="size-3" />
                      </span>
                    </span>
                  )}
                  {you && onChooseLabel && !inGame ? (
                    <LabelPicker player={p} onChoose={onChooseLabel}>
                      <Avatar name={p.name} src={p.avatar} online={p.connected} dim={!p.connected} />
                    </LabelPicker>
                  ) : (
                    <Avatar name={p.name} src={p.avatar} online={p.connected} dim={!p.connected} />
                  )}
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1 font-medium">
                    {you && onRename ? <OwnName name={p.name} onRename={onRename} /> : <span class="truncate">{p.name}</span>}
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
