import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  SETTINGS_LIMITS,
  SOURCE_KINDS,
  type ClientMsg,
  type LobbyView,
  type PublicPlayer,
  type Settings,
  type TrackInfo,
} from '../../shared/protocol';
import { spotify } from '../spotify/api';
import { Avatar, IconCheck, IconCrown, IconDisc, IconHeart, IconList, IconMusic, IconX } from './ui';

interface PanelProps {
  view: LobbyView;
  isHost: boolean;
  send: (msg: ClientMsg) => boolean;
}

const playerName = (view: LobbyView, id: string) => view.players.find((p) => p.id === id)?.name ?? 'Someone who left';

// ───────────────────────────── sources (where a song was found) ─────────────────────────────

const MAX_PILLS = 4;

function PillGroup({ label, icon, items, color }: { label: string; icon: ComponentChildren; items: string[]; color: string }) {
  if (!items.length) return null;
  const shown = items.slice(0, MAX_PILLS);
  const hidden = items.slice(MAX_PILLS);
  return (
    <div class="flex flex-wrap items-center gap-1">
      <span class="mr-0.5 flex items-center gap-1 text-xs text-base-content/60">
        {icon}
        {label}
      </span>
      {shown.map((name) => (
        <span key={name} class={`badge badge-soft badge-sm ${color} max-w-56`}>
          <span class="truncate">{name}</span>
        </span>
      ))}
      {hidden.length > 0 && (
        <span class="tooltip" data-tip={hidden.join(', ')}>
          <span class="badge badge-ghost badge-sm">+{hidden.length} more</span>
        </span>
      )}
    </div>
  );
}

/** Groups "Liked Songs", "Album · X", "Playlist · Y" into tidy pill rows. */
export function SourceList({ sources }: { sources: string[] }) {
  const liked = sources.includes('Liked Songs');
  const albums = sources.filter((s) => s.startsWith('Album · ')).map((s) => s.slice(8));
  const playlists = sources.filter((s) => s.startsWith('Playlist · ')).map((s) => s.slice(11));
  const top = sources.filter((s) => s.startsWith('Top Songs · ')).map((s) => s.slice(12));
  return (
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
      {liked && (
        <span class="badge badge-soft badge-sm badge-secondary">
          <IconHeart class="size-3" /> Liked Songs
        </span>
      )}
      <PillGroup label="Top songs" icon={<IconCrown class="size-3.5" />} items={top} color="badge-warning" />
      <PillGroup label={albums.length > 1 ? 'Albums' : 'Album'} icon={<IconDisc class="size-3.5" />} items={albums} color="badge-accent" />
      <PillGroup
        label={playlists.length > 1 ? 'Playlists' : 'Playlist'}
        icon={<IconList class="size-3.5" />}
        items={playlists}
        color="badge-info"
      />
    </div>
  );
}

// ───────────────────────────── lobby / settings ─────────────────────────────

function NumberSetting({
  label,
  hint,
  field,
  settings,
  disabled,
  onCommit,
}: {
  label: string;
  hint?: string;
  field: keyof typeof SETTINGS_LIMITS;
  settings: Settings;
  disabled: boolean;
  onCommit: (patch: Partial<Settings>) => void;
}) {
  const [value, setValue] = useState(String(settings[field]));
  useEffect(() => setValue(String(settings[field])), [settings[field]]);
  const [min, max] = SETTINGS_LIMITS[field];
  const commit = () => {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return setValue(String(settings[field]));
    onCommit({ [field]: Math.min(max, Math.max(min, n)) });
  };
  return (
    <fieldset class="fieldset">
      <legend class="fieldset-legend">{label}</legend>
      <input
        type="number"
        class="input w-full"
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onInput={(e) => setValue(e.currentTarget.value)}
        onChange={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
      {hint && <p class="label">{hint}</p>}
    </fieldset>
  );
}

function SettingsCard({ view, isHost, send }: PanelProps) {
  const s = view.settings;
  const update = (patch: Partial<Settings>) => send({ t: 'settings', settings: patch });
  const disabled = !isHost;
  return (
    <div class="card card-border bg-base-100">
      <div class="card-body">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="card-title">Lobby settings</h2>
          {!isHost && <span class="badge badge-ghost">Only the host can change these</span>}
        </div>
        <fieldset class="fieldset">
          <legend class="fieldset-legend">Game ends after</legend>
          <div role="tablist" class="tabs tabs-box w-fit">
            <button
              role="tab"
              aria-selected={s.mode === 'rounds'}
              class={`tab ${s.mode === 'rounds' ? 'tab-active' : ''} ${disabled ? 'tab-disabled' : ''}`}
              disabled={disabled}
              onClick={() => update({ mode: 'rounds' })}
            >
              Number of rounds
            </button>
            <button
              role="tab"
              aria-selected={s.mode === 'score'}
              class={`tab ${s.mode === 'score' ? 'tab-active' : ''} ${disabled ? 'tab-disabled' : ''}`}
              disabled={disabled}
              onClick={() => update({ mode: 'score' })}
            >
              Target score
            </button>
          </div>
        </fieldset>
        <div class="grid grid-cols-2 gap-x-4 sm:grid-cols-4">
          {s.mode === 'rounds' ? (
            <NumberSetting label="Rounds" hint="songs to play" field="rounds" settings={s} disabled={disabled} onCommit={update} />
          ) : (
            <NumberSetting label="Target score" hint="first to reach it wins" field="targetScore" settings={s} disabled={disabled} onCommit={update} />
          )}
          <NumberSetting label="Correct guess" hint="points per right person" field="correctPoints" settings={s} disabled={disabled} onCommit={update} />
          <NumberSetting label="Wrong guess" hint="points subtracted" field="wrongPoints" settings={s} disabled={disabled} onCommit={update} />
          <NumberSetting label="Vote time" hint="seconds" field="voteSeconds" settings={s} disabled={disabled} onCommit={update} />
        </div>
        <SourceToggles view={view} disabled={disabled} onChange={(sources) => update({ sources })} />
      </div>
    </div>
  );
}

/** Which parts of everyone's library count for the game. */
function SourceToggles({ view, disabled, onChange }: { view: LobbyView; disabled: boolean; onChange: (sources: Settings['sources']) => void }) {
  const enabled = view.settings.sources;
  const topOn = enabled.some((k) => k.startsWith('top_'));
  const noTop = view.players.filter((p) => p.library === 'ready' && p.hasTop === false);
  return (
    <fieldset class="fieldset">
      <legend class="fieldset-legend">Songs that count</legend>
      <div class="grid gap-2 sm:grid-cols-2">
        {SOURCE_KINDS.map(({ kind, label, hint }) => {
          const on = enabled.includes(kind);
          return (
            <label
              key={kind}
              class={`flex items-center gap-3 rounded-box border border-base-300 px-3 py-2 ${disabled ? '' : 'cursor-pointer hover:bg-base-200'}`}
            >
              <input
                type="checkbox"
                class="toggle toggle-primary toggle-sm"
                checked={on}
                disabled={disabled || (on && enabled.length === 1)}
                onChange={() => onChange(on ? enabled.filter((k) => k !== kind) : [...enabled, kind])}
              />
              <span class="flex min-w-0 flex-col">
                <span class="text-sm">{label}</span>
                <span class="text-xs text-base-content/50">{hint}</span>
              </span>
            </label>
          );
        })}
      </div>
      {topOn && noTop.length > 0 && (
        <p class="label text-warning">
          No top songs from {noTop.map((p) => p.name).join(', ')} – they need to reload the page and reconnect Spotify.
        </p>
      )}
    </fieldset>
  );
}

export function LobbyPanel({ view, isHost, send }: PanelProps) {
  const ready = view.players.filter((p) => p.library === 'ready');
  const loading = view.players.filter((p) => p.library === 'loading' || p.library === 'uploading' || p.library === 'none');
  const s = view.settings;
  return (
    <div class="flex flex-col gap-4">
      <div class="card card-border bg-base-100">
        <div class="card-body">
          <h2 class="card-title">How to play</h2>
          <ul class="steps steps-vertical">
            <li class="step step-neutral">A random song from someone's library plays on everyone's Spotify</li>
            <li class="step step-neutral">Pick everyone you think has it saved — yourself included</li>
            <li class="step step-neutral">
              +{s.correctPoints} per right person, −{s.wrongPoints} per wrong one. Votes stay hidden until time is up
            </li>
          </ul>
        </div>
      </div>

      <SettingsCard view={view} isHost={isHost} send={send} />

      <div class="card card-border bg-base-100">
        <div class="card-body gap-4">
          <div class="stats stats-vertical sm:stats-horizontal">
            <div class="stat">
              <div class="stat-title">Libraries ready</div>
              <div class="stat-value">
                {ready.length}
                <span class="text-base-content/40">/{view.players.length}</span>
              </div>
              <div class="stat-desc truncate">{loading.length ? `Loading: ${loading.map((p) => p.name).join(', ')}` : 'Everyone is ready'}</div>
            </div>
            <div class="stat">
              <div class="stat-title">Songs in the pool</div>
              <div class="stat-value">{view.poolSize.toLocaleString()}</div>
              <div class="stat-desc">unique songs, versions merged</div>
            </div>
            <div class="stat">
              <div class="stat-title">Game length</div>
              <div class="stat-value">{s.mode === 'rounds' ? s.rounds : s.targetScore}</div>
              <div class="stat-desc">{s.mode === 'rounds' ? 'rounds' : 'points to win'}</div>
            </div>
          </div>
          <div class="card-actions items-center justify-end">
            {loading.length > 0 && <span class="text-sm text-base-content/60">Players still loading join the pool when done.</span>}
            {isHost ? (
              <div class="aura aura-glow text-primary">
                <button class="btn btn-primary btn-lg" disabled={!ready.length} onClick={() => send({ t: 'start' })}>
                  Start game
                </button>
              </div>
            ) : (
              <span class="flex items-center gap-2 text-sm text-base-content/60">
                <span class="loading loading-dots loading-sm" /> Waiting for the host to start
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ───────────────────────────── track card ─────────────────────────────

const coverCache = new Map<string, Promise<string | undefined>>();

/** Cover URL of a track; looks it up on Spotify when the owner's library didn't include one. */
function useCover(track: TrackInfo): string | undefined {
  const [url, setUrl] = useState(track.image);
  useEffect(() => {
    setUrl(track.image);
    if (track.image) return;
    let alive = true;
    let p = coverCache.get(track.id);
    if (!p) {
      p = spotify<{ album?: { images?: { url: string; width?: number | null }[] } }>(`/tracks/${encodeURIComponent(track.id)}`)
        .then((t) => {
          const imgs = [...(t.album?.images ?? [])].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
          return (imgs.find((i) => (i.width ?? 0) >= 160) ?? imgs[imgs.length - 1])?.url;
        })
        .catch(() => undefined);
      coverCache.set(track.id, p);
    }
    void p.then((u) => alive && u && setUrl(u));
    return () => {
      alive = false;
    };
  }, [track.id, track.image]);
  return url;
}

function Cover({ track, size }: { track: TrackInfo; size: string }) {
  const src = useCover(track);
  return src ? (
    <div class="relative shrink-0">
      {/* blurred copy of the cover as a soft glow behind it */}
      <img src={src} alt="" aria-hidden="true" class={`absolute inset-0 ${size} scale-110 rounded-box object-cover opacity-50 blur-xl`} />
      <img src={src} alt={`Cover of ${track.album}`} class={`relative ${size} rounded-box object-cover shadow-lg`} />
    </div>
  ) : (
    <div class={`flex ${size} shrink-0 items-center justify-center rounded-box bg-base-300`}>
      <IconMusic class="size-8 opacity-40" />
    </div>
  );
}

/** Compact song header: cover, round label, title, artists · album, and an optional element on the right. */
function TrackCard({ track, label, aside }: { track: TrackInfo; label: string; aside?: ComponentChildren }) {
  return (
    <div class="flex items-center gap-4">
      <Cover track={track} size="size-20 sm:size-24" />
      <div class="min-w-0 flex-1">
        <div class="text-xs font-medium tracking-wide text-base-content/50 uppercase">{label}</div>
        <div class="line-clamp-2 text-xl font-bold sm:text-2xl" title={track.name}>
          {track.name}
        </div>
        <div class="truncate text-sm text-base-content/70">
          {track.artists.join(', ')}
          <span class="text-base-content/40"> · {track.album}</span>
        </div>
      </div>
      {aside}
    </div>
  );
}

// ───────────────────────────── voting ─────────────────────────────

function useNow(interval = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(id);
  }, [interval]);
  return now;
}

function roundLabel(view: LobbyView, n: number) {
  return view.settings.mode === 'rounds' ? `Round ${n} of ${view.settings.rounds}` : `Round ${n} · first to ${view.settings.targetScore}`;
}

function Timer({ left, total }: { left: number; total: number }) {
  const seconds = Math.min(999, Math.ceil(left / 1000));
  const pct = Math.round((left / total) * 100);
  const color = seconds <= 5 ? 'text-error' : seconds <= 10 ? 'text-warning' : 'text-base-content';
  return (
    <div
      class={`radial-progress ${color} transition-colors`}
      style={`--value:${pct};--size:4.5rem;--thickness:5px;`}
      aria-valuenow={pct}
      role="progressbar"
    >
      <span class="countdown font-mono text-2xl font-bold">
        <span style={`--value:${seconds};`} aria-live="polite" aria-label={String(seconds)}>
          {seconds}
        </span>
      </span>
    </div>
  );
}

function LockedAvatars({ players }: { players: PublicPlayer[] }) {
  if (!players.length) return null;
  const shown = players.slice(0, 6);
  return (
    <div class="avatar-group -space-x-3">
      {shown.map((p) => (
        <Avatar key={p.id} name={p.name} src={p.avatar} size="size-7" />
      ))}
      {players.length > shown.length && (
        <div class="avatar avatar-placeholder">
          <div class="size-7 rounded-full bg-neutral text-neutral-content">
            <span class="text-xs">+{players.length - shown.length}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function VotingPanel({ view, isHost, send, clockOffset }: PanelProps & { clockOffset: number }) {
  const r = view.round!;
  const [selected, setSelected] = useState<string[]>(r.myVote);
  useEffect(() => setSelected(r.myVote), [r.number]);
  const now = useNow();
  const total = view.settings.voteSeconds * 1000;
  const left = Math.max(0, r.endsAt - (now + clockOffset));
  const connected = view.players.filter((p) => p.connected);
  const locked = view.players.filter((p) => r.locked.includes(p.id));

  const toggle = (id: string) => {
    if (r.myLocked) return;
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    setSelected(next);
    send({ t: 'vote', targets: next });
  };

  return (
    <div class="card card-border bg-base-100">
      <div class="card-body gap-5">
        <TrackCard track={r.track} label={roundLabel(view, r.number)} aside={<Timer left={left} total={total} />} />

        <div>
          <h3 class="text-lg font-semibold">Who has this song saved?</h3>
          <p class="mb-3 text-sm text-base-content/60">Select everyone you think has it. You can include yourself.</p>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {view.players.map((p) => {
              const on = selected.includes(p.id);
              return (
                <button
                  key={p.id}
                  class={`btn btn-lg h-auto justify-start gap-3 py-2 ${on ? 'btn-secondary' : 'btn-soft'} ${!p.connected ? 'opacity-60' : ''}`}
                  disabled={r.myLocked}
                  onClick={() => toggle(p.id)}
                  aria-pressed={on}
                >
                  <Avatar name={p.name} src={p.avatar} size="size-8" />
                  <span class="truncate text-base">{p.name}</span>
                  {on && <IconCheck class="ml-auto size-5" />}
                </button>
              );
            })}
          </div>
        </div>

        <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
          <button class="btn btn-primary" disabled={r.myLocked} onClick={() => send({ t: 'lock' })}>
            {r.myLocked ? (
              <>
                <IconCheck class="size-4" /> Locked in
              </>
            ) : selected.length ? (
              `Lock in ${selected.length} pick${selected.length > 1 ? 's' : ''}`
            ) : (
              'Lock in (no vote)'
            )}
          </button>
          <div class="flex items-center gap-2 text-sm text-base-content/60">
            <LockedAvatars players={locked} />
            <span>
              {r.locked.length} / {connected.length} locked in
            </span>
          </div>
          <div class="hidden flex-1 sm:block" />
          {isHost && (
            <button class="btn btn-ghost btn-sm" onClick={() => send({ t: 'skip_wait' })}>
              End voting now
            </button>
          )}
        </div>
        {!r.myLocked && <p class="-mt-3 text-xs text-base-content/50">Your selection counts when the time runs out, even without locking in.</p>}
      </div>
    </div>
  );
}

// ───────────────────────────── reveal ─────────────────────────────

function Delta({ value }: { value: number }) {
  const cls = value > 0 ? 'badge-success' : value < 0 ? 'badge-error' : 'badge-ghost';
  return <span class={`badge badge-soft font-mono font-semibold ${cls}`}>{value > 0 ? `+${value}` : value}</span>;
}

export function RevealPanel({ view, isHost, send }: PanelProps) {
  const r = view.round!;
  const rev = r.reveal!;
  const owners = new Set(rev.owners.map((o) => o.id));
  const meWaiting = r.waitingFor.includes(view.you);
  const myDelta = rev.deltas[view.you] ?? 0;
  const voters = view.players
    .map((p) => ({ p, picks: rev.votes[p.id] ?? [], delta: rev.deltas[p.id] ?? 0 }))
    .sort((a, b) => b.delta - a.delta || b.p.score - a.p.score);

  return (
    <div class="card card-border bg-base-100">
      <div class="card-body gap-4">
        <TrackCard
          track={r.track}
          label={`${roundLabel(view, r.number)} · Results`}
          aside={
            <div class="flex flex-col items-end gap-0.5">
              <span class="text-xs text-base-content/50">You</span>
              <span class={`font-mono text-2xl font-bold ${myDelta > 0 ? 'text-success' : myDelta < 0 ? 'text-error' : 'text-base-content/50'}`}>
                {myDelta > 0 ? `+${myDelta}` : myDelta}
              </span>
            </div>
          }
        />

        <div>
          <h3 class="mb-1.5 text-sm font-semibold text-base-content/70">Saved by</h3>
          {rev.owners.length ? (
            <ul class="list rounded-box bg-base-200">
              {rev.owners.map((o) => {
                const p = view.players.find((x) => x.id === o.id);
                return (
                  <li key={o.id} class="list-row items-center gap-3 px-3 py-2">
                    <Avatar name={p?.name ?? '?'} src={p?.avatar} size="size-7" />
                    <div class="list-col-grow flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                      <span class="font-semibold">{playerName(view, o.id)}</span>
                      <SourceList sources={o.sources} />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p class="text-sm text-base-content/60">Nobody who is still in the lobby.</p>
          )}
        </div>

        <div class="overflow-x-auto">
          <table class="table table-zebra table-sm">
            <thead>
              <tr>
                <th>Player</th>
                <th>Guessed</th>
                <th class="text-right">Points</th>
              </tr>
            </thead>
            <tbody>
              {voters.map(({ p, picks, delta }) => (
                <tr key={p.id}>
                  <td>
                    <div class="flex items-center gap-2 font-medium">
                      <Avatar name={p.name} src={p.avatar} size="size-6" />
                      {p.name}
                    </div>
                  </td>
                  <td>
                    {picks.length ? (
                      <div class="flex flex-wrap gap-1">
                        {picks.map((id) => (
                          <span key={id} class={`badge badge-sm ${owners.has(id) ? 'badge-success' : 'badge-error'}`}>
                            {owners.has(id) ? <IconCheck class="size-3" /> : <IconX class="size-3" />}
                            {playerName(view, id)}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span class="text-base-content/40">no vote</span>
                    )}
                  </td>
                  <td class="text-right">
                    <Delta value={delta} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
          <button class="btn btn-primary" disabled={!meWaiting} onClick={() => send({ t: 'continue' })}>
            {meWaiting ? 'Continue' : 'Waiting for others…'}
          </button>
          {r.waitingFor.length > 0 && (
            <span class="text-sm text-base-content/60">Waiting for: {r.waitingFor.map((id) => playerName(view, id)).join(', ')}</span>
          )}
          <div class="hidden flex-1 sm:block" />
          {isHost && r.waitingFor.length > 0 && (
            <button class="btn btn-ghost btn-sm" onClick={() => send({ t: 'skip_wait' })}>
              Skip waiting
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ───────────────────────────── finished ─────────────────────────────

const PODIUM = [
  { place: 2, height: 'h-20', medal: '🥈' },
  { place: 1, height: 'h-28', medal: '🥇' },
  { place: 3, height: 'h-14', medal: '🥉' },
];

export function FinishedPanel({ view, isHost, send }: PanelProps) {
  const ranking = [...view.players].sort((a, b) => b.score - a.score);
  // Competition ranking: equal scores share a place.
  const places = ranking.map((p) => ranking.findIndex((x) => x.score === p.score) + 1);
  const podium = PODIUM.map((slot) => ({ ...slot, player: ranking[slot.place - 1] })).filter((s) => s.player);
  const rest = ranking.slice(3);

  return (
    <div class="flex flex-col gap-4">
      <div class="card card-border bg-base-100">
        <div class="card-body items-center gap-6 text-center">
          <h2 class="text-4xl font-black">Game over</h2>
          {view.endReason && <p class="text-sm text-base-content/60">{view.endReason}</p>}

          <div class="flex w-full max-w-lg items-end justify-center gap-3">
            {podium.map(({ place, height, medal, player }) => (
              <div key={player!.id} class="flex flex-1 flex-col items-center gap-2">
                <Avatar name={player!.name} src={player!.avatar} size={place === 1 ? 'size-16' : 'size-12'} />
                <div class="w-full truncate font-semibold">{player!.name}</div>
                <div class="font-mono text-lg font-bold">{player!.score}</div>
                <div class={`flex w-full ${height} items-start justify-center rounded-t-box bg-base-200 pt-2 text-3xl`}>{medal}</div>
              </div>
            ))}
          </div>

          {rest.length > 0 && (
            <ul class="list w-full max-w-lg rounded-box bg-base-200 text-left">
              {rest.map((p, i) => (
                <li key={p.id} class="list-row items-center">
                  <span class="w-6 text-center font-mono text-base-content/60">{places[i + 3]}.</span>
                  <Avatar name={p.name} src={p.avatar} size="size-8" />
                  <span class="list-col-grow truncate font-medium">{p.name}</span>
                  <span class="font-mono font-bold">{p.score}</span>
                </li>
              ))}
            </ul>
          )}

          {isHost ? (
            <div class="card-actions justify-center">
              <button class="btn btn-primary" onClick={() => send({ t: 'start' })}>
                Play again
              </button>
              <button class="btn" onClick={() => send({ t: 'to_lobby' })}>
                Back to lobby
              </button>
            </div>
          ) : (
            <span class="flex items-center gap-2 text-sm text-base-content/60">
              <span class="loading loading-dots loading-sm" /> Waiting for the host
            </span>
          )}
        </div>
      </div>
      <SettingsCard view={view} isHost={isHost} send={send} />
    </div>
  );
}
