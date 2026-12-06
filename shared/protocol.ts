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
}

export const DEFAULT_SETTINGS: Settings = {
  mode: 'rounds',
  rounds: 20,
  targetScore: 50,
  correctPoints: 3,
  wrongPoints: 1,
  voteSeconds: 30,
};

export const SETTINGS_LIMITS = {
  rounds: [1, 200],
  targetScore: [5, 1000],
  correctPoints: [1, 100],
  wrongPoints: [0, 100],
  voteSeconds: [10, 120],
} as const;

export type LibraryStatus = 'none' | 'loading' | 'uploading' | 'ready' | 'error';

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
}

export interface TrackInfo {
  id: string;
  name: string;
  artists: string[];
  album: string;
  image?: string;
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
  serverNow: number;
}

export type ClientMsg =
  | { t: 'hello'; id: string; secret: string; name: string; avatar?: string; create?: boolean }
  | { t: 'lib_progress'; loaded: number; total: number; stage?: string }
  | { t: 'lib_error'; message: string }
  | { t: 'lib_begin'; sources: string[]; total: number; skipped?: number }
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
  | { t: 'ping' }
  | { t: 'log'; level: 'info' | 'warn' | 'error'; msg: string; data?: Record<string, unknown> };

export type ServerMsg =
  | { t: 'state'; state: LobbyView }
  | { t: 'play'; round: number; trackId: string }
  | { t: 'error'; code: ErrorCode; message: string }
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
