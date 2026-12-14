import type { ComponentChildren } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import {
  SETTINGS_LIMITS,
  SOURCE_KINDS,
  type ClientMsg,
  type LobbyView,
  type PublicPlayer,
  type Settings,
  type TrackInfo,
  type UnguessedSong,
} from '../../shared/protocol';
import { CoverAvatar, PickRecord, PlayerCover } from './PlayerCover';
import { spotify } from '../spotify/api';
import {
  IconCheck,
  IconDisc,
  IconHeart,
  IconList,
  IconTrend,
  HouseSleeve,
  SideEyeMark,
  IconPlay,
  IconSpeakerX,
  IconX,
  PlayerOrderContext,
  playerLabel,
  printLabel,
  SleeveStack,
  type PlayerLabel,
  useConfirm,
  usePlayerLabel,
} from './ui';

interface PanelProps {
  view: LobbyView;
  isHost: boolean;
  send: (msg: ClientMsg) => boolean;
}

const playerName = (view: LobbyView, id: string) => view.players.find((p) => p.id === id)?.name ?? 'Someone who left';

/** Shared surface for the main column. */
const SURFACE = 'card bg-base-100 shadow-surface';

// ───────────────────────────── sources (where a song was found) ─────────────────────────────

/** "A, B +3" */
function shortList(items: string[]) {
  return items.length > 2 ? `${items.slice(0, 2).join(', ')} +${items.length - 2}` : items.join(', ');
}

/** One muted line: "♥ Liked Songs  ◎ After Hours  ≡ Car, Gym 2024". The full list is in the tooltip. */
function SourceLine({ sources }: { sources: string[] }) {
  const pick = (prefix: string) => sources.filter((s) => s.startsWith(prefix)).map((s) => s.slice(prefix.length));
  const groups = [
    { icon: <IconHeart class="size-3.5" />, label: 'Liked Songs', items: sources.includes('Liked Songs') ? ['Liked Songs'] : [] },
    { icon: <IconTrend class="size-3.5" />, label: 'Top songs', items: pick('Top Songs · ') },
    { icon: <IconDisc class="size-3.5" />, label: 'Albums', items: pick('Album · ') },
    { icon: <IconList class="size-3.5" />, label: 'Playlists', items: pick('Playlist · ') },
  ].filter((g) => g.items.length);
  const full = groups.map((g) => (g.label === 'Liked Songs' ? g.label : `${g.label}: ${g.items.join(', ')}`)).join(' · ');
  return (
    <p class="flex min-w-0 items-center gap-3 overflow-hidden text-sm whitespace-nowrap text-base-content/70" title={full}>
      {groups.map((g) => (
        <span key={g.label} class="flex shrink-0 items-center gap-1 last:min-w-0 last:shrink">
          <span class="shrink-0" aria-label={g.label === 'Liked Songs' ? undefined : g.label}>
            {g.icon}
          </span>
          <span class="truncate">{g.label === 'Top songs' ? `Top ${g.items.join(', ')}` : g.label === 'Liked Songs' ? 'Liked' : shortList(g.items)}</span>
        </span>
      ))}
    </p>
  );
}

// ───────────────────────────── lobby / settings ─────────────────────────────

function NumberSetting({
  label,
  hint,
  field,
  settings,
  onCommit,
}: {
  label: string;
  hint?: string;
  field: keyof typeof SETTINGS_LIMITS;
  settings: Settings;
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
      <legend class="fieldset-legend font-medium">{label}</legend>
      <input
        type="number"
        class="input type-wide w-full tabular-nums"
        min={min}
        max={max}
        value={value}
        onInput={(e) => setValue(e.currentTarget.value)}
        onChange={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
      {hint && <p class="label">{hint}</p>}
    </fieldset>
  );
}

/** The host edits the settings; everyone else gets them as a read-only summary. */
function SettingsCard({ view, isHost, send }: PanelProps) {
  const s = view.settings;
  if (!isHost) return <SettingsSummary settings={s} />;
  const update = (patch: Partial<Settings>) => send({ t: 'settings', settings: patch });
  return (
    <section class={SURFACE}>
      <div class="card-body gap-4 p-5 sm:p-7">
        <h2 class="type-wide text-xl">Settings</h2>
        <fieldset class="fieldset">
          <legend class="fieldset-legend font-medium">Game ends after</legend>
          <div class="join">
            <input
              type="radio"
              name="end-mode"
              class="btn join-item"
              aria-label="Number of rounds"
              checked={s.mode === 'rounds'}
              onChange={() => update({ mode: 'rounds' })}
            />
            <input
              type="radio"
              name="end-mode"
              class="btn join-item"
              aria-label="Target score"
              checked={s.mode === 'score'}
              onChange={() => update({ mode: 'score' })}
            />
          </div>
        </fieldset>
        <div class="grid grid-cols-2 gap-x-4 sm:grid-cols-4">
          {s.mode === 'rounds' ? (
            <NumberSetting label="Rounds" field="rounds" settings={s} onCommit={update} />
          ) : (
            <NumberSetting label="Target score" field="targetScore" settings={s} onCommit={update} />
          )}
          <NumberSetting label="Correct guess" field="correctPoints" settings={s} onCommit={update} />
          <NumberSetting label="Wrong guess (−)" field="wrongPoints" settings={s} onCommit={update} />
          <NumberSetting label="Vote time (s)" field="voteSeconds" settings={s} onCommit={update} />
        </div>
        <SourceToggles view={view} onChange={(sources) => update({ sources })} />
      </div>
    </section>
  );
}

function SettingsSummary({ settings: s }: { settings: Settings }) {
  const items: [string, string][] = [
    s.mode === 'rounds' ? ['Rounds', String(s.rounds)] : ['Target score', String(s.targetScore)],
    ['Correct guess', `+${s.correctPoints}`],
    ['Wrong guess', `−${s.wrongPoints}`],
    ['Vote time', `${s.voteSeconds} s`],
  ];
  const on = SOURCE_KINDS.filter((k) => s.sources.includes(k.kind));
  const tops = on.filter((k) => k.kind.startsWith('top_')).map((k) => k.label.split('· ')[1]);
  const sources = [...on.filter((k) => !k.kind.startsWith('top_')).map((k) => k.label), ...(tops.length ? [`Top songs (${tops.join(', ')})`] : [])];
  return (
    <section class="rounded-box border border-base-300 p-5 sm:p-6">
      <h2 class="type-wide mb-3 text-lg">Settings</h2>
      <dl class="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        {items.map(([label, value]) => (
          <div key={label}>
            <dt class="text-sm text-base-content/70">{label}</dt>
            <dd class="type-wide text-xl tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p class="mt-4 text-sm text-pretty text-base-content/70">Songs from {sources.join(', ')}</p>
    </section>
  );
}

/** Which parts of everyone's library count for the game. */
function SourceToggles({ view, onChange }: { view: LobbyView; onChange: (sources: Settings['sources']) => void }) {
  const enabled = view.settings.sources;
  const topOn = enabled.some((k) => k.startsWith('top_'));
  const noTop = view.players.filter((p) => p.library === 'ready' && p.hasTop === false);
  return (
    <fieldset class="fieldset">
      <legend class="fieldset-legend font-medium">Songs that count</legend>
      <div class="grid gap-x-6 sm:grid-cols-2">
        {SOURCE_KINDS.map(({ kind, label, hint }) => {
          const on = enabled.includes(kind);
          return (
            <label
              key={kind}
              class="flex cursor-pointer items-center gap-3 border-b border-base-300/70 py-2.5"
            >
              <span class="flex min-w-0 flex-1 flex-col">
                <span class={`text-sm ${on ? 'font-medium' : 'text-base-content/70'}`}>{label}</span>
                {hint && <span class="text-xs text-base-content/70">{hint}</span>}
              </span>
              <input
                type="checkbox"
                class="toggle toggle-primary toggle-sm"
                checked={on}
                disabled={on && enabled.length === 1}
                onChange={() => onChange(on ? enabled.filter((k) => k !== kind) : [...enabled, kind])}
              />
            </label>
          );
        })}
      </div>
      {topOn && noTop.length > 0 && (
        <p class="label text-warning">
          No top songs from {noTop.map((p) => p.name).join(', ')} (reload needed)
        </p>
      )}
    </fieldset>
  );
}

export function LobbyPanel({ view, isHost, send, children }: PanelProps & { children: ComponentChildren }) {
  const roster = useContext(PlayerOrderContext);
  const ready = view.players.filter((p) => p.library === 'ready');
  const loading = view.players.filter((p) => p.library === 'loading' || p.library === 'uploading' || p.library === 'none');
  const loadingNames = loading.map((p) => p.name).join(', ');
  const s = view.settings;
  const deaf = view.players.filter((p) => p.connected && (p.audio === 'none' || p.audio === 'failed'));
  return (
    <div class="flex flex-col gap-6">
      <section class={SURFACE}>
        <div class="card-body gap-5 p-5 sm:flex-row sm:items-center sm:px-7">
          <div class="flex min-w-0 flex-1 items-center gap-6">
            <div class="hidden xl:block">
              <SleeveStack
                size="6rem"
                peek={0.62}
                class="-rotate-6"
                owners={ready.map((p) => playerLabel(p.name, roster))}
              >
                <HouseSleeve />
              </SleeveStack>
            </div>
            <div class="min-w-0 flex-1">
              <h2 class="type-display text-3xl text-balance sm:text-4xl">
                {view.poolSize.toLocaleString()} {view.poolSize === 1 ? 'song' : 'songs'}
              </h2>
              <p class="mt-2 text-base font-medium">
                {ready.length} of {view.players.length} {view.players.length === 1 ? 'library' : 'libraries'} ready
              </p>
              {loading.length > 0 && (
                <p class="mt-1 flex items-center gap-2 text-sm text-base-content/70">
                  <span class="loading loading-dots loading-xs shrink-0" />
                  <span class="truncate" title={loadingNames}>
                    Loading {loadingNames}
                  </span>
                </p>
              )}
            </div>
          </div>
          {isHost ? (
            <div class="flex min-w-0 flex-col items-stretch gap-2 sm:max-w-52 sm:items-end">
              <button class="btn btn-primary btn-lg px-6" disabled={!ready.length} onClick={() => send({ t: 'start' })}>
                <IconPlay class="size-4 fill-current" /> Start game
              </button>
              {deaf.length > 0 && (
                <p class="flex items-center gap-1.5 text-sm wrap-anywhere text-warning" title={deaf.map((p) => p.name).join(', ')}>
                  <IconSpeakerX class="size-4 shrink-0" />
                  {deaf.length === 1 ? `${deaf[0].name} can't hear yet` : `${deaf.length} can't hear yet`}
                </p>
              )}
            </div>
          ) : (
            <span class="flex items-center gap-2 text-sm text-base-content/70">
              <span class="loading loading-dots loading-sm" /> Waiting for the host to start
            </span>
          )}
        </div>
        <div class="grid grid-cols-2 items-center gap-x-3 gap-y-1 border-t sm:flex sm:flex-wrap sm:gap-x-5 border-base-content/10 px-5 py-3 text-sm text-base-content/80 sm:px-7">
          <span class="font-semibold">{s.mode === 'rounds' ? `${s.rounds} rounds` : `First to ${s.targetScore} points`}</span>
          <span>{s.voteSeconds}s to vote</span>
          <span><b class="text-success">+{s.correctPoints}</b> per correct pick</span>
          <span><b class="text-error">−{s.wrongPoints}</b> per wrong pick</span>
        </div>
      </section>

      {children}

      <TasteCard view={view} />

      <SettingsCard view={view} isHost={isHost} send={send} />
    </div>
  );
}

/** Best final scores of all games ever played, on any lobby. */
export function HighScoreCard({ view }: { view: LobbyView }) {
  const list = view.highscores ?? [];
  if (!list.length) return null;
  const day = (at: number) => new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <section class={SURFACE}>
      <div class="card-body gap-2 p-4">
        <h2 class="type-wide text-lg">High scores</h2>
        <ol class="divide-y divide-base-content/10">
          {list.map((h, i) => (
            <li key={`${h.at}-${h.name}-${i}`} class="flex items-center gap-3 py-2 last:pb-0">
              <div class="relative ml-1 size-11 shrink-0 -rotate-3" aria-hidden="true">
                <PlayerCover name={h.name} label={h.label ? printLabel(h.label) : playerLabel(h.name)} />
                <span class={`type-wide absolute -bottom-1 -left-1.5 grid size-5 place-items-center rounded-full text-xs ring-2 ring-base-100 ${
                  i === 0 ? 'bg-primary text-primary-content' : 'bg-neutral text-neutral-content'
                }`}>{i + 1}</span>
              </div>
              <div class="min-w-0 flex-1">
                <div class="truncate font-medium" title={h.name}>
                  {h.name}
                </div>
                <time class="block text-xs text-base-content/75" dateTime={new Date(h.at).toISOString()}>
                  {day(h.at)}
                </time>
              </div>
              <span class={`type-display text-2xl leading-none tabular-nums xl:text-3xl ${i === 0 ? 'text-primary' : ''}`}>{h.score}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const HOT = 70;

/** How many songs each pair of players has in common, as % of the smaller library. */
function TasteCard({ view }: { view: LobbyView }) {
  const t = view.taste;
  const players = view.players.filter((p) => (t?.songs[p.id] ?? 0) > 0);
  if (!t || players.length < 2) return null;
  const shared = new Map(t.pairs.map((x) => [`${x.a}\n${x.b}`, x.shared]));
  const common = (a: string, b: string) => shared.get(a < b ? `${a}\n${b}` : `${b}\n${a}`) ?? 0;

  return (
    <section class={SURFACE}>
      <div class="card-body gap-3 p-5 sm:p-7">
        <div>
          <h2 class="type-wide text-xl">Taste overlap</h2>
          <p class="text-sm text-base-content/70">% of the smaller library in common</p>
        </div>
        <div class="-mx-1.5 overflow-x-auto px-1.5">
          <table class="table table-sm w-auto border-separate border-spacing-1">
            <thead>
              <tr>
                <th />
                {players.map((p) => (
                  <th key={p.id} class="text-center" title={p.name}>
                    <div class="flex justify-center">
                      <CoverAvatar player={p} size="size-8" />
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {players.map((row) => (
                <tr key={row.id}>
                  <th class="pl-0">
                    <div class="flex items-center gap-2">
                      <CoverAvatar player={row} size="size-8" />
                      <span class="max-w-32 truncate font-medium">{row.name}</span>
                    </div>
                  </th>
                  {players.map((col) => {
                    if (col.id === row.id) {
                      return <td key={col.id} class="rounded-field bg-base-200" aria-label="Same player" />;
                    }
                    const n = common(row.id, col.id);
                    const pct = Math.round((n / Math.min(t.songs[row.id], t.songs[col.id])) * 100);
                    // Text has to stay readable: hot cells are solid primary, the rest a tint under normal text.
                    const hot = pct >= HOT;
                    const fill = hot ? 100 : Math.max(6, (pct / HOT) * 40);
                    return (
                      <td
                        key={col.id}
                        class={`type-wide min-w-14 rounded-field text-center tabular-nums ${hot ? 'text-primary-content' : ''}`}
                        style={{ backgroundColor: `color-mix(in oklab, var(--color-primary) ${fill}%, transparent)` }}
                        title={`${row.name} & ${col.name}: ${n.toLocaleString()} songs in common`}
                      >
                        {pct}%
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

// ───────────────────────────── round stage ─────────────────────────────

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

/** Main surface of a round, tinted by the song's cover. */
function Stage({ cover, children }: { cover?: string; children: ComponentChildren }) {
  return (
    <section class={`${SURFACE} relative isolate overflow-clip`}>
      {cover && <div class="stage-art" style={{ backgroundImage: `url("${cover}")` }} aria-hidden="true" />}
      <div class="stage-veil" aria-hidden="true" />
      <div class="card-body relative gap-6 p-5 sm:p-7">{children}</div>
    </section>
  );
}

/** Bottom row of a round; sticks to the bottom of the window so the main button is always in reach. */
function ActionBar({ children }: { children: ComponentChildren }) {
  return (
    <div class="sticky bottom-0 z-20 -mx-5 -mb-5 flex flex-col gap-3 rounded-b-box border-t border-base-content/10 bg-base-100/85 px-5 py-4 backdrop-blur-md sm:-mx-7 sm:-mb-7 sm:flex-row sm:items-center sm:px-7">
      {children}
    </div>
  );
}

/** Little equalizer that bounces while the song plays. */
function Equalizer({ playing }: { playing: boolean }) {
  return (
    <span class={`eq text-primary ${playing ? '' : 'is-paused'}`} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

const SLEEVE = {
  voting: 'clamp(8rem, 16vw, 10.5rem)',
  reveal: 'clamp(7rem, 13vw, 8.5rem)',
};

/** Sleeve with the record, round label, title, artists and album. */
function TrackHero({
  track,
  cover,
  size,
  label,
  peek,
  fromPeek,
  spinning,
  owners,
  sticker,
}: {
  track: TrackInfo;
  cover?: string;
  size: string;
  label: ComponentChildren;
  peek: number;
  fromPeek?: number;
  spinning?: boolean;
  owners?: PlayerLabel[];
  sticker?: ComponentChildren;
}) {
  return (
    <div class="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-7">
      <div class="relative self-start sm:self-auto">
        <SleeveStack size={size} peek={peek} fromPeek={fromPeek} spinning={spinning} owners={owners}>
          {cover ? (
            <img src={cover} alt={`Cover of ${track.album}`} />
          ) : (
            <HouseSleeve />
          )}
        </SleeveStack>
        {sticker}
      </div>
      <div class="min-w-0 flex-1 sm:pr-16">
        <div class="mb-2 flex items-center gap-2 text-sm font-medium text-base-content/70">{label}</div>
        <h2 class="type-display line-clamp-2 pb-1 text-3xl sm:text-4xl" title={track.name}>
          {track.name}
        </h2>
        <p class="mt-1.5 truncate text-lg font-medium">{track.artists.join(', ')}</p>
        <p class="truncate text-sm text-base-content/75">{track.album}</p>
      </div>
    </div>
  );
}

function roundLabel(view: LobbyView, n: number) {
  return view.settings.mode === 'rounds' ? `Round ${n} of ${view.settings.rounds}` : `Round ${n}, first to ${view.settings.targetScore}`;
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

function Timer({ left, total }: { left: number; total: number }) {
  const seconds = Math.min(999, Math.ceil(left / 1000));
  const pct = Math.round((left / total) * 100);
  const color = seconds <= 5 ? 'text-error' : seconds <= 10 ? 'text-warning' : 'text-base-content';
  return (
    <div
      class={`radial-progress ${color} transition-colors`}
      style={`--value:${pct};--size:3.75rem;--thickness:4px;`}
      aria-valuenow={pct}
      aria-valuetext={`${seconds} seconds left`}
      role="progressbar"
      aria-label="Time left"
    >
      <span class="countdown type-wide text-xl" aria-hidden="true">
        <span style={`--value:${seconds};`}>{seconds}</span>
      </span>
      {/* Screen readers hear the clock only when it gets close, not every second. */}
      <span class="sr-only" aria-live="polite">
        {seconds === 10 || seconds === 5 ? `${seconds} seconds left` : ''}
      </span>
    </div>
  );
}

function LockedCovers({ players }: { players: PublicPlayer[] }) {
  if (!players.length) return null;
  const shown = players.slice(0, 6);
  return (
    <div class="flex -space-x-1.5">
      {shown.map((p) => (
        <CoverAvatar key={p.id} player={p} size="size-6 rounded-sm ring-2 ring-base-100" />
      ))}
      {players.length > shown.length && (
        <div class="relative grid size-6 place-items-center rounded-sm bg-neutral text-xs text-neutral-content ring-2 ring-base-100">
          +{players.length - shown.length}
        </div>
      )}
    </div>
  );
}

export function VotingPanel({ view, isHost, send, clockOffset }: PanelProps & { clockOffset: number }) {
  const r = view.round!;
  const cover = useCover(r.track);
  const [selected, setSelected] = useState<string[]>(r.myVote);
  useEffect(() => setSelected(r.myVote), [r.number]);
  const now = useNow();
  const total = view.settings.voteSeconds * 1000;
  const left = Math.max(0, r.endsAt - (now + clockOffset));
  const connected = view.players.filter((p) => p.connected);
  const locked = connected.filter((p) => r.locked.includes(p.id));
  const lockedOnline = locked.length;
  const me = view.players.find((p) => p.id === view.you);
  const hearing = left > 0 && (me?.audio ?? 'ok') === 'ok';
  const [confirmDialog, confirm] = useConfirm();
  const endVoting = async () => {
    const open = connected.length - lockedOnline;
    const ok =
      open <= 0 ||
      (await confirm({
        title: 'End voting now?',
        text: `${open} ${open === 1 ? "player hasn't" : "players haven't"} locked in yet.`,
        confirmLabel: 'End voting',
      }));
    if (ok) send({ t: 'skip_wait' });
  };

  const toggle = (id: string) => {
    if (r.myLocked) return;
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    setSelected(next);
    send({ t: 'vote', targets: next });
  };

  return (
    <Stage cover={cover}>
      <div class="absolute top-5 right-5 z-10 sm:top-7 sm:right-7">
        <Timer left={left} total={total} />
      </div>

      <TrackHero
        key={r.number}
        track={r.track}
        cover={cover}
        size={SLEEVE.voting}
        label={
          <>
            <Equalizer playing={hearing} />
            {roundLabel(view, r.number)}
          </>
        }
        peek={0.45}
        fromPeek={0}
        spinning={hearing}
      />

      <div>
        <h3 class="type-wide mb-4 flex items-center gap-2.5 text-xl">
          <SideEyeMark class="w-10 shrink-0" />
          {r.myLocked ? (selected.length ? 'Your picks' : 'No vote') : 'Who saved this one?'}
        </h3>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {view.players.map((p) => {
            const on = selected.includes(p.id);
            return (
              <button
                key={p.id}
                class={`btn relative h-auto min-h-14 min-w-0 justify-start gap-2 rounded-box py-1 pr-3 pl-2.5 ${
                  on ? 'btn-primary' : 'border-base-300 bg-base-200/65 hover:border-primary/70'
                } ${r.myLocked ? 'pointer-events-none' : ''} ${r.myLocked && !on ? 'opacity-50' : ''} ${!p.connected ? 'opacity-75' : ''}`}
                aria-disabled={r.myLocked}
                onClick={() => toggle(p.id)}
                aria-pressed={on}
                title={p.name}
              >
                <PickRecord player={p} selected={on} />
                <span class={`line-clamp-2 min-w-0 text-left leading-tight wrap-anywhere whitespace-normal ${p.name.length > 12 ? 'text-sm' : 'text-base'}`}>{p.name}</span>
                {on && <IconCheck class="absolute bottom-1 left-1 z-10 size-4 rounded-full bg-primary-content p-0.5 text-primary ring-2 ring-primary" />}
              </button>
            );
          })}
        </div>
      </div>

      <ActionBar>
        <button class="btn btn-secondary btn-lg" disabled={r.myLocked} onClick={() => send({ t: 'lock' })}>
          {r.myLocked ? (
            <>
              <IconCheck class="size-5" /> Locked in
            </>
          ) : selected.length ? (
            `Lock in ${selected.length} pick${selected.length > 1 ? 's' : ''}`
          ) : (
            'Lock in (no vote)'
          )}
        </button>
        <div class="flex items-center gap-2 text-sm text-base-content/70">
          <LockedCovers players={locked} />
          <span class="tabular-nums">
            {lockedOnline} / {connected.length} locked in
          </span>
        </div>
        <div class="hidden flex-1 sm:block" />
        {isHost && (
          <button class="btn btn-ghost btn-sm" onClick={() => void endVoting()}>
            End voting now
          </button>
        )}
      </ActionBar>
      {confirmDialog}
    </Stage>
  );
}

// ───────────────────────────── reveal ─────────────────────────────

function Delta({ value }: { value: number }) {
  const cls = value > 0 ? 'badge-success' : value < 0 ? 'badge-error' : 'badge-ghost';
  return <span class={`badge badge-soft type-wide tabular-nums ${cls}`}>{value > 0 ? `+${value}` : value}</span>;
}

/** Your points for the round, stuck onto the sleeve like a price tag. */
function ScoreSticker({ value }: { value: number }) {
  const color = value > 0 ? 'bg-secondary text-secondary-content' : value < 0 ? 'bg-error text-error-content' : 'bg-base-300 text-base-content';
  return (
    <div
      class={`sticker pop outline-1 -outline-offset-5 outline-current absolute -bottom-4 -left-4 z-10 size-16 sm:size-18 ${color}`}
      role="img"
      aria-label={`You got ${value} points this round`}
    >
      <span class="flex flex-col items-center leading-none">
        <span class="text-xl sm:text-2xl">{value > 0 ? `+${value}` : value}</span>
        <span class="mt-0.5 text-[0.7rem] font-bold tracking-normal">you</span>
      </span>
    </div>
  );
}

export function RevealPanel({ view, isHost, send }: PanelProps) {
  const r = view.round!;
  const rev = r.reveal!;
  const cover = useCover(r.track);
  const owners = new Set(rev.owners.map((o) => o.id));
  const meWaiting = r.waitingFor.includes(view.you);
  const myDelta = rev.deltas[view.you] ?? 0;
  const order = useContext(PlayerOrderContext);
  const ownerLabels = rev.owners.map((o) => playerLabel(view.players.find((p) => p.id === o.id)?.name ?? o.id, order));
  const voters = view.players
    .map((p) => ({ p, picks: rev.votes[p.id] ?? [], delta: rev.deltas[p.id] ?? 0 }))
    .sort((a, b) => b.delta - a.delta || b.p.score - a.p.score);

  return (
    <Stage cover={cover}>
      <TrackHero
        key={r.number}
        track={r.track}
        cover={cover}
        size={SLEEVE.reveal}
        label={`${roundLabel(view, r.number)}, results`}
        peek={0.55}
        fromPeek={0.45}
        owners={ownerLabels}
        sticker={<ScoreSticker value={myDelta} />}
      />

      <section>
        <h3 class="type-wide mb-3 flex items-center gap-2.5 text-xl">
          <SideEyeMark class="w-10" /> Saved by
        </h3>
        {rev.owners.length ? (
          <ul class="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            {rev.owners.map((o) => {
              const p = view.players.find((x) => x.id === o.id);
              return (
                <li key={o.id} class="flex min-w-0 items-center gap-3">
                  {p && <PickRecord player={p} selected />}
                  <div class="min-w-0 flex-1">
                    <p class="type-wide truncate">{playerName(view, o.id)}</p>
                    <SourceLine sources={o.sources} />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p class="text-sm text-base-content/70">Nobody who is still in the lobby.</p>
        )}
      </section>

      <section>
        <h3 class="type-wide mb-1 text-xl">Votes</h3>
        <div class="-mx-1.5 overflow-x-auto px-1.5">
          <table class="table table-sm max-sm:block">
            <thead class="text-base-content/80 max-sm:sr-only">
              <tr class="border-base-content/10">
                <th class="pl-0">Player</th>
                <th>Guessed</th>
                <th class="pr-0 text-right">Points</th>
              </tr>
            </thead>
            <tbody class="max-sm:block">
              {voters.map(({ p, picks, delta }) => (
                <tr key={p.id} class="border-base-content/10 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:py-2">
                  <td class="pl-0 max-sm:py-1">
                    <div class="flex items-center gap-2 font-medium">
                      <CoverAvatar player={p} size="size-8" />
                      <span class="truncate sm:max-w-44" title={p.name}>{p.name}</span>
                    </div>
                  </td>
                  <td class="max-sm:col-span-2 max-sm:row-start-2 max-sm:py-1 max-sm:pr-0 max-sm:pl-10">
                    {picks.length ? (
                      <div class="flex flex-wrap gap-1">
                        {picks.map((id) => (
                          <span key={id} class={`badge badge-soft badge-sm h-auto min-h-5 max-w-full wrap-anywhere ${owners.has(id) ? 'badge-success' : 'badge-error'}`}>
                            {owners.has(id) ? <IconCheck class="size-3" /> : <IconX class="size-3" />}
                            {playerName(view, id)}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span class="text-base-content/75">no vote</span>
                    )}
                  </td>
                  <td class="pr-0 text-right max-sm:col-start-2 max-sm:row-start-1 max-sm:py-1">
                    <Delta value={delta} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ActionBar>
        {meWaiting ? (
          <button class="btn btn-primary btn-lg" onClick={() => send({ t: 'continue' })}>
            Continue
          </button>
        ) : (
          <span class="badge badge-soft badge-success badge-lg h-12 gap-2 px-5 font-semibold">
            <IconCheck class="size-4" /> Ready
          </span>
        )}
        {r.waitingFor.length > 0 && (
          <span class="text-sm text-base-content/70">Waiting for {r.waitingFor.map((id) => playerName(view, id)).join(', ')}</span>
        )}
        <div class="hidden flex-1 sm:block" />
        {isHost && r.waitingFor.length > 0 && (
          <button class="btn btn-ghost btn-sm" onClick={() => send({ t: 'skip_wait' })}>
            Skip waiting
          </button>
        )}
      </ActionBar>
    </Stage>
  );
}

// ───────────────────────────── finished ─────────────────────────────

/** A player's record standing in the shelf: score on top, name down the spine, label pattern at the foot. */
type MeterStage = 'warm' | 'settling' | 'done';

const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Drives the reveal: the columns jump around like an equalizer, then settle from last place to first,
 * the winners last. Click skips to the end; with reduced motion it starts there.
 */
function useMeterReveal(steps: number) {
  const [stage, setStage] = useState<MeterStage>(() => (prefersReducedMotion() ? 'done' : 'warm'));
  const [tick, setTick] = useState(0);
  const gap = Math.min(420, 2400 / Math.max(1, steps));
  useEffect(() => {
    if (stage === 'warm') {
      const noise = setInterval(() => setTick((t) => t + 1), 130);
      const next = setTimeout(() => setStage('settling'), 1100);
      return () => {
        clearInterval(noise);
        clearTimeout(next);
      };
    }
    if (stage === 'settling') {
      const done = setTimeout(() => setStage('done'), steps * gap + 900);
      return () => clearTimeout(done);
    }
  }, [stage]);
  return { stage, tick, gap, skip: () => setStage('done') };
}

/** How the display is divided: whole segments above and below zero, each worth `per` points. */
type MeterScale = { above: number; below: number; per: number };

function meterScale(scores: number[]): MeterScale {
  const top = Math.max(0, ...scores);
  const bottom = Math.min(0, ...scores);
  const per = Math.max(1, Math.ceil((top - bottom) / 24));
  const below = Math.ceil(-bottom / per);
  // At least 12 segments, so small scores still get a proper display with headroom.
  const above = Math.max(Math.ceil(top / per), 12 - below, 1);
  return { above, below, per };
}

function MeterColumn({
  player,
  scale,
  stage,
  tick,
  delay,
  winner,
}: {
  player: PublicPlayer;
  scale: MeterScale;
  stage: MeterStage;
  tick: number;
  delay: number;
  winner: boolean;
}) {
  const label = usePlayerLabel(player.name);
  const { above, below, per } = scale;
  const total = above + below;
  const pct = (segments: number) => `${((segments / total) * 100).toFixed(3)}%`;
  const v = player.score;
  // Lit segments; any score other than zero lights at least one.
  const lit = (x: number) => (x === 0 ? 0 : Math.max(1, Math.round(Math.abs(x) / per)));
  const up = v > 0 ? Math.min(above, lit(v)) : 0;
  const down = v < 0 ? Math.min(below, lit(v)) : 0;
  // While warming up, every column bounces to a random level above zero.
  const noiseUp = Math.round(above * (0.2 + 0.8 * Math.abs(Math.sin(tick * 1.7 + label.hue))));
  const shownUp = stage === 'warm' ? noiseUp : up;
  const shownDown = stage === 'warm' ? 0 : down;
  const t = pct(above - shownUp);
  const b = pct(below - shownDown);
  const timing =
    stage === 'warm'
      ? '--dur:130ms;--delay:0ms;'
      : stage === 'settling'
        ? `--dur:700ms;--delay:${delay}ms;--score-delay:${delay + 450}ms;`
        : '--dur:250ms;--delay:0ms;--score-delay:0ms;';
  return (
    <div class="meter-col" style={`--pl-h:${label.hue};--t:${t};--b:${b};--seg-h:${(100 / total).toFixed(4)}%;${timing}`}>
      <div class="meter-seg is-off" />
      <div class="meter-seg is-on" />
      {winner && <div class="meter-peak" style={{ top: `calc(${pct(above - up)} - 9px)` }} />}
      <span
        class="meter-score type-wide text-lg tabular-nums"
        style={
          v < 0
            ? `top:calc(100% - ${pct(below - down)} + 4px);--shift:0%`
            : `top:calc(${pct(above - up)} - ${winner ? 14 : 4}px)`
        }
      >
        {v}
      </span>
    </div>
  );
}

/** Final scores as a hi-fi level meter: column height is the score, the winners get the brass peak marker. */
function LevelMeter({ ranking, winners, onDone }: { ranking: PublicPlayer[]; winners: Set<string>; onDone: () => void }) {
  const scores = ranking.map((p) => p.score);
  const scale = meterScale(scores);
  // Each distinct score is one reveal step, lowest first; the winners settle last.
  const levels = [...new Set(scores)].sort((a, b) => a - b);
  const { stage, tick, gap, skip } = useMeterReveal(levels.length);
  useEffect(() => {
    if (stage === 'done') onDone();
  }, [stage]);
  const n = ranking.length;
  const meterGap = n > 12 ? '0.25rem' : n > 8 ? '0.5rem' : '0.75rem';
  const avatar = n > 12 ? 'size-6' : n > 8 ? 'size-8' : 'size-10';
  const zero = ((scale.above / (scale.above + scale.below)) * 100).toFixed(3);
  // Same order left to right as the ranking: highest first.
  return (
    <div style={`--meter-gap:${meterGap}`}>
      <div
        class={`meter is-${stage} ${scale.below ? 'has-negative' : ''}`}
        onClick={skip}
        aria-hidden="true"
        title={stage === 'done' ? undefined : 'Click to skip'}
      >
        <div class="meter-row relative">
          {scale.below > 0 && <div class="meter-zero" style={{ top: `${zero}%` }} />}
          {ranking.map((p) => (
            <MeterColumn
              key={p.id}
              player={p}
              scale={scale}
              stage={stage}
              tick={tick}
              delay={levels.indexOf(p.score) * gap + (winners.has(p.id) ? 300 : 0)}
              winner={winners.has(p.id)}
            />
          ))}
        </div>
      </div>
      <ul class="meter-names" aria-hidden="true">
        {ranking.map((p) => (
          <li key={p.id} class="flex flex-col items-center gap-1.5 text-center" title={`${p.name}: ${p.score}`}>
            <CoverAvatar player={p} size={avatar} />
            {n <= 10 && <span class={`w-full truncate text-xs ${winners.has(p.id) ? 'font-bold' : ''}`}>{p.name}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Small sleeve for a song nobody guessed: cover, title, and whose it was. */
function UnguessedSleeve({ song, view }: { song: UnguessedSong; view: LobbyView }) {
  const cover = useCover(song.track);
  const owners = song.owners.map((id) => view.players.find((p) => p.id === id)).filter((p) => p !== undefined);
  return (
    <li class="flex min-w-0 flex-col gap-2">
      <div class="mini-sleeve">
        {cover ? (
          <img src={cover} alt={`Cover of ${song.track.album}`} loading="lazy" />
        ) : (
          <HouseSleeve />
        )}
      </div>
      <div class="min-w-0">
        <p class="truncate font-semibold" title={song.track.name}>
          {song.track.name}
        </p>
        <p class="truncate text-sm text-base-content/75">{song.track.artists.join(', ')}</p>
      </div>
      <div class="flex items-center gap-2" aria-label={`Saved by ${owners.map((p) => p.name).join(', ')}`}>
        <div class="flex -space-x-2">
          {owners.map((p) => (
            <CoverAvatar key={p.id} player={p} />
          ))}
        </div>
        <span class="truncate text-sm" aria-hidden="true">
          {owners.map((p) => p.name).join(', ')}
        </span>
      </div>
    </li>
  );
}

export function FinishedPanel({ view, isHost, send }: PanelProps) {
  const ranking = [...view.players].sort((a, b) => b.score - a.score);
  // Competition ranking: equal scores share a place. Everyone on the top score gets a gold record.
  const placeOf = (p: PublicPlayer) => ranking.findIndex((x) => x.score === p.score) + 1;
  const winners = ranking.filter((p) => placeOf(p) === 1);
  const unguessed = view.unguessed ?? [];
  const [revealed, setRevealed] = useState(prefersReducedMotion);
  const names = winners.map((p) => p.name);
  const headline =
    names.length === 1 ? `${names[0]} wins` : `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]} win`;

  return (
    <section class={SURFACE}>
      <div class="card-body gap-8 p-5 sm:p-7">
        <div class="text-center">
          <h2 key={String(revealed)} class={`type-display text-5xl text-balance ${revealed ? 'headline-in' : ''}`}>
            {revealed && winners.length ? headline : 'Game over'}
          </h2>
          {view.endReason && <p class="mt-2 text-base-content/75">{view.endReason}</p>}
        </div>

        <LevelMeter ranking={ranking} winners={new Set(winners.map((p) => p.id))} onDone={() => setRevealed(true)} />
        <ol class="sr-only" aria-label="Final ranking">
          {ranking.map((p) => (
            <li key={p.id}>
              Place {placeOf(p)}: {p.name}, {p.score} points
            </li>
          ))}
        </ol>

        {unguessed.length > 0 && (
          <section>
            <h3 class="type-wide mb-4 text-center text-xl">Nobody guessed</h3>
            <ul class="grid grid-cols-[repeat(auto-fit,minmax(7rem,9rem))] justify-center gap-x-5 gap-y-6">
              {unguessed.map((song) => (
                <UnguessedSleeve key={song.track.id} song={song} view={view} />
              ))}
            </ul>
          </section>
        )}

        {isHost ? (
          <div class="flex flex-wrap justify-center gap-2">
            <button class="btn btn-primary btn-lg" onClick={() => send({ t: 'start' })}>
              Play again
            </button>
            <button class="btn btn-lg" onClick={() => send({ t: 'to_lobby' })}>
              Back to lobby
            </button>
          </div>
        ) : (
          <span class="flex items-center justify-center gap-2 text-sm text-base-content/75">
            <span class="loading loading-dots loading-sm" /> Waiting for the host
          </span>
        )}
      </div>
    </section>
  );
}
