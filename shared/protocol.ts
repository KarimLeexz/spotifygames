/** Wire format shared between browser and Cloudflare Worker. */

/** Compact track as uploaded by a player. */
export interface TrackIn {
  /** Spotify track id */
  i: string;
  /** Track name */
  n: string;
  /** Artists as [id, name] */
  a: [string, string][];
  /** Duration in ms */
  d: number;
  /** ISRC, if known (album tracks from saved albums don't carry one) */
  s?: string;
  /** Album name */
  al: string;
  /** Album image URL */
  im?: string;
  /** Matching key (see shared/matching.ts) */
  k: string;
  /** Indices into the player's `sources` list (where the track was found) */
  src: number[];
  /** Rank (1-50) in the player's Spotify top tracks: s = ~4 weeks, m = ~6 months, l = ~1 year */
  tr?: TopRanks;
}

export interface TopRanks {
  s?: number;
  m?: number;
  l?: number;
}

/** Kind of library source; the host decides which kinds count. */
export type SourceKind = 'liked' | 'album' | 'playlist' | 'collab' | 'top_short' | 'top_medium' | 'top_long';

export const SOURCE_KINDS: { kind: SourceKind; label: string; hint?: string }[] = [
  { kind: 'liked', label: 'Liked Songs' },
  { kind: 'album', label: 'Saved albums' },
  { kind: 'playlist', label: 'Own playlists', hint: 'only songs you added' },
  { kind: 'collab', label: 'Collaborative playlists', hint: 'only songs you added' },
  { kind: 'top_short', label: 'Top songs · 4 weeks' },
  { kind: 'top_medium', label: 'Top songs · 6 months' },
  { kind: 'top_long', label: 'Top songs · 1 year' },
];

export const TOP_SOURCE = {
  top_short: 'Top Songs · 4 weeks',
  top_medium: 'Top Songs · 6 months',
  top_long: 'Top Songs · 1 year',
} as const;

/** Derives the kind from a source name (for clients that don't send kinds). */
export function kindOfSource(name: string): SourceKind {
  if (name === 'Liked Songs') return 'liked';
  if (name.startsWith('Album · ')) return 'album';
  for (const [kind, label] of Object.entries(TOP_SOURCE)) if (name === label) return kind as SourceKind;
  return 'playlist';
}

export type Phase = 'lobby' | 'voting' | 'reveal' | 'finished';

export interface Settings {
  mode: 'rounds' | 'score';
  rounds: number;
  targetScore: number;
  correctPoints: number;
  /** Points subtracted per wrong guess (positive number). */
  wrongPoints: number;
  voteSeconds: number;
  /** Source kinds whose songs count. */
  sources: SourceKind[];
}

export const DEFAULT_SETTINGS: Settings = {
  mode: 'rounds',
  rounds: 20,
  targetScore: 50,
  correctPoints: 3,
  wrongPoints: 1,
  voteSeconds: 30,
  sources: SOURCE_KINDS.map((k) => k.kind),
};

export const SETTINGS_LIMITS = {
  rounds: [1, 200],
  targetScore: [5, 1000],
  correctPoints: [1, 100],
  wrongPoints: [0, 100],
  voteSeconds: [10, 120],
} as const;

export type LibraryStatus = 'none' | 'loading' | 'uploading' | 'ready' | 'error';

/** Whether a player hears the songs: ok, no device chosen, playback failed, or deliberately not playing on their side. */
export type AudioStatus = 'ok' | 'none' | 'failed' | 'off';
export const AUDIO_STATUSES: readonly AudioStatus[] = ['ok', 'none', 'failed', 'off'];

/** A player's own record label: index into the label hues and a print pattern. */
export interface LabelChoice {
  hue: number;
  pattern: number;
}
export const LABEL_HUE_COUNT = 10;
export const LABEL_PATTERN_COUNT = 5;

/** Default print in lobby join order. Neighbours are three hues apart. */
export function defaultLabel(index: number): LabelChoice {
  return { hue: (index * 3) % LABEL_HUE_COUNT, pattern: index % LABEL_PATTERN_COUNT };
}

export function isLabelChoice(x: unknown): x is LabelChoice {
  const l = x as LabelChoice;
  return (
    !!l &&
    Number.isInteger(l.hue) &&
    Number.isInteger(l.pattern) &&
    l.hue >= 0 &&
    l.hue < LABEL_HUE_COUNT &&
    l.pattern >= 0 &&
    l.pattern < LABEL_PATTERN_COUNT
  );
}

export interface PublicPlayer {
  id: string;
  name: string;
  avatar?: string;
  connected: boolean;
  score: number;
  library: LibraryStatus;
  /** Progress while loading/uploading, track count when ready */
  loaded: number;
  total: number;
  /** What the library loader is currently doing, e.g. "Liked Songs" or "Spotify rate limit, waiting 20 s". */
  stage?: string;
  /** Tracks that could not be loaded (skipped Spotify pages). */
  skipped?: number;
  /** Library includes Spotify top tracks (missing for outdated clients or permissions). */
  hasTop?: boolean;
  /** Unknown until the player's client reports it. */
  audio?: AudioStatus;
  /** Chosen by the player; without one the label follows the join order. */
  label?: LabelChoice;
}

export interface TrackInfo {
  id: string;
  name: string;
  artists: string[];
  album: string;
  image?: string;
}

export interface TopTrack extends TrackInfo {
  ranks: TopRanks;
}

export interface Reveal {
  owners: { id: string; sources: string[] }[];
  votes: Record<string, string[]>;
  deltas: Record<string, number>;
}

export interface RoundView {
  number: number;
  track: TrackInfo;
  endsAt: number;
  /** Players who locked in their vote (who they voted for stays hidden). */
  locked: string[];
  /** Players who have selected at least one person (hidden targets). */
  voting: string[];
  myVote: string[];
  myLocked: boolean;
  reveal?: Reveal;
  /** Reveal phase: players who still have to press continue. */
  waitingFor: string[];
}

/** A round where at least one person voted but nobody picked any of the owners. */
export interface UnguessedSong {
  track: TrackInfo;
  owners: string[];
}

/** Songs (from the current pool) two players have in common. */
export interface TasteOverlap {
  /** playerId -> songs in the pool */
  songs: Record<string, number>;
  pairs: { a: string; b: string; shared: number }[];
}

export interface ChatEntry {
  /** Sender id; the name is kept so messages of players who left still read right. */
  from: string;
  name: string;
  text: string;
  at: number;
}

/** One player's final score of a finished game (all lobbies). */
export interface HighScore {
  name: string;
  score: number;
  at: number;
  /** Print at game end. Scores from before cover art have no label. */
  label?: LabelChoice;
}

/** Capture the print in lobby order, before filtering players or ranking scores. */
export function scoreEntries(players: readonly Pick<PublicPlayer, 'name' | 'score' | 'label'>[], at: number): HighScore[] {
  return players.flatMap(({ name, score, label }, index) =>
    score > 0 ? [{ name, score, at, label: label ? { ...label } : defaultLabel(index) }] : [],
  );
}

export const HIGHSCORE_SHOWN = 3;

export const CHAT_MAX_LEN = 300;
export const NAME_MAX_LEN = 32;

export interface LobbyView {
  code: string;
  phase: Phase;
  settings: Settings;
  hostId: string;
  you: string;
  players: PublicPlayer[];
  round?: RoundView;
  roundsPlayed: number;
  /** Total unique songs in the pool. */
  poolSize: number;
  /** Reason the game ended (e.g. out of songs). */
  endReason?: string;
  /** Lobby phase only. */
  taste?: TasteOverlap;
  /** Finished phase only: songs of this game where nobody picked a single owner. */
  unguessed?: UnguessedSong[];
  /** Lobby phase only: best final scores of all games ever, best first. */
  highscores?: HighScore[];
  /** Latest chat messages, oldest first. */
  chat: ChatEntry[];
  serverNow: number;
}

export type ClientMsg =
  | { t: 'hello'; id: string; secret: string; name: string; avatar?: string; create?: boolean }
  /** `fresh`: a deliberate reload, the old library stays usable until the new one arrives. */
  | { t: 'lib_progress'; loaded: number; total: number; stage?: string; fresh?: boolean }
  | { t: 'lib_error'; message: string }
  | { t: 'lib_begin'; sources: string[]; kinds?: SourceKind[]; total: number; skipped?: number }
  | { t: 'lib_chunk'; tracks: TrackIn[] }
  | { t: 'lib_end' }
  | { t: 'settings'; settings: Partial<Settings> }
  | { t: 'start' }
  | { t: 'vote'; targets: string[] }
  | { t: 'lock' }
  | { t: 'continue' }
  | { t: 'skip_wait' }
  | { t: 'kick'; id: string }
  | { t: 'to_lobby' }
  | { t: 'leave' }
  | { t: 'rename'; name: string }
  | { t: 'chat'; text: string }
  | { t: 'audio'; status: AudioStatus }
  | { t: 'label'; label: LabelChoice }
  | { t: 'ping' }
  /** Debug: request another player's Spotify top tracks. */
  | { t: 'peek_top'; id: string }
  | { t: 'log'; level: 'info' | 'warn' | 'error'; msg: string; data?: Record<string, unknown> };

export type ServerMsg =
  | { t: 'state'; state: LobbyView }
  | { t: 'play'; round: number; trackId: string }
  | { t: 'error'; code: ErrorCode; message: string }
  | { t: 'top_tracks'; id: string; tracks: TopTrack[] }
  | { t: 'pong' };

export type ErrorCode =
  | 'not_found'
  | 'code_taken'
  | 'kicked'
  | 'full'
  | 'bad_secret'
  | 'not_host'
  | 'invalid'
  | 'no_songs';

/** Access-request registry */
export interface AccessStatus {
  status: 'pending' | 'active' | 'unknown';
  appIndex?: number;
  clientId?: string;
  name?: string;
}

export interface AdminEntry {
  id: string;
  name: string;
  email?: string;
  appIndex: number;
  status: 'pending' | 'active';
  createdAt: number;
}
