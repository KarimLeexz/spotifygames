import { DurableObject } from 'cloudflare:workers';
import { MAX_PLAYERS, MAX_TRACKS_PER_PLAYER } from '../../shared/config';
import {
  AUDIO_STATUSES,
  DEFAULT_SETTINGS,
  isLabelChoice,
  type TasteOverlap,
  kindOfSource,
  SETTINGS_LIMITS,
  SOURCE_KINDS,
  CHAT_MAX_LEN,
  NAME_MAX_LEN,
  type AudioStatus,
  type ChatEntry,
  type HighScore,
  type ClientMsg,
  type ErrorCode,
  type LabelChoice,
  type LibraryStatus,
  type LobbyView,
  type Phase,
  type Reveal,
  type ServerMsg,
  type Settings,
  type SourceKind,
  type TopTrack,
  type TrackIn,
  type TrackInfo,
  type UnguessedSong,
} from '../../shared/protocol';
import { buildIndex, type SongGroup, type SongIndex } from './songIndex';

interface Player {
  id: string;
  secret: string;
  name: string;
  avatar?: string;
  ws?: WebSocket;
  connected: boolean;
  disconnectedAt?: number;
  joinedAt: number;
  score: number;
  library: LibraryStatus;
  loaded: number;
  total: number;
  stage?: string;
  skipped?: number;
  logCount: number;
  libStartedAt?: number;
  sources: string[];
  /** Kind of each entry in `sources` */
  kinds: SourceKind[];
  tracks: TrackIn[];
  pending?: TrackIn[];
  audio?: AudioStatus;
  label?: LabelChoice;
  lastChatAt?: number;
}

const CHAT_KEEP = 60;

/** What survives a restart of the Durable Object (deploys, evictions). Libraries are stored separately. */
interface SavedState {
  v: number;
  code: string;
  phase: Phase;
  settings: Settings;
  hostId: string;
  players: {
    id: string;
    secret: string;
    name: string;
    avatar?: string;
    joinedAt: number;
    score: number;
    disconnectedAt?: number;
    label?: LabelChoice;
  }[];
  kicked: string[];
  round?: {
    number: number;
    group: { trackIds: string[]; owners: [string, string[]][]; tracks: [string, TrackIn][] };
    track: TrackIn;
    endsAt: number;
    votes: [string, string[]][];
    locked: string[];
    continued: string[];
    waitingFor: string[];
    reveal?: Reveal;
  };
  roundsPlayed: number;
  played: string[];
  recentPicks: string[];
  endReason?: string;
  unguessed?: UnguessedSong[];
}

interface SavedLibrary {
  sources: string[];
  kinds: SourceKind[];
  skipped: number;
  tracks: TrackIn[];
}

const STATE_VERSION = 1;
/** Libraries are stored as JSON split into rows (SQLite rows are limited to 2 MB). */
const LIB_ROW_CHARS = 500_000;
/** Extra voting time after a restart, so players can reconnect first. */
const RESTORE_VOTE_GRACE_MS = 8_000;

const KINDS = new Set<string>(SOURCE_KINDS.map((k) => k.kind));

interface Round {
  number: number;
  group: SongGroup;
  track: TrackIn;
  endsAt: number;
  votes: Map<string, string[]>;
  locked: Set<string>;
  continued: Set<string>;
  waitingFor: Set<string>;
  reveal?: Reveal;
}

const HOST_GRACE_MS = 20_000;
const EMPTY_LOBBY_TTL_MS = 30 * 60_000;

const str = (v: unknown, max: number): string | undefined =>
  typeof v === 'string' && v.length > 0 && v.length <= max ? v : undefined;

const cleanName = (v: unknown): string => {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX_LEN) : '';
  return s || 'Player';
};

function shuffleIndex(n: number): number {
  return Math.floor(Math.random() * n);
}

/** Relative pick chance for the last, second-to-last and third-to-last picked player. */
const RECENT_PICK_WEIGHTS = [0.2, 0.45, 0.7];

function weightedIndex(weights: number[]): number {
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return weights.length - 1;
}

function validTrack(t: unknown): t is TrackIn {
  if (!t || typeof t !== 'object') return false;
  const x = t as Record<string, unknown>;
  return (
    typeof x.i === 'string' &&
    x.i.length <= 64 &&
    typeof x.n === 'string' &&
    typeof x.k === 'string' &&
    Array.isArray(x.a) &&
    Array.isArray(x.src) &&
    typeof x.d === 'number'
  );
}

export class Lobby extends DurableObject<Env> {
  private code = '';
  private initialized = false;
  private phase: Phase = 'lobby';
  private settings: Settings = { ...DEFAULT_SETTINGS };
  private hostId = '';
  private players = new Map<string, Player>();
  private kicked = new Set<string>();
  private round?: Round;
  private roundsPlayed = 0;
  private played = new Set<string>();
  /** Player ids of the most recent picks, newest first. */
  private recentPicks: string[] = [];
  private endReason?: string;
  /** Songs of the current game nobody guessed, shown at game over. */
  private unguessed: UnguessedSong[] = [];
  /** Latest chat messages (in memory only; a restart clears them). */
  private chat: ChatEntry[] = [];
  /** Global top scores, refreshed whenever the lobby (re)opens its waiting room. */
  private highscores: HighScore[] = [];
  private index: SongIndex = { groups: [], playerGroups: new Map() };
  private taste: TasteOverlap = { songs: {}, pairs: [] };

  private voteTimer?: ReturnType<typeof setTimeout>;
  private hostTimer?: ReturnType<typeof setTimeout>;
  /** Last state JSON written to storage (skips identical writes). */
  private lastSaved = '';

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.restore();
    if (this.initialized) void this.loadHighscores();
  }

  private get registry() {
    return this.env.REGISTRY.get(this.env.REGISTRY.idFromName('main'));
  }

  private setHighscores(list: HighScore[]) {
    if (JSON.stringify(list) === JSON.stringify(this.highscores)) return;
    this.highscores = list;
    if (this.phase === 'lobby') this.broadcast();
  }

  private async loadHighscores() {
    try {
      this.setHighscores(await this.registry.topScores());
    } catch (err) {
      this.log('highscores_failed', { error: String(err) }, 'warn');
    }
  }

  /** Every player's final score counts, so one game can fill several places. */
  private async submitHighscores() {
    const at = Date.now();
    const list = [...this.players.values()].filter((p) => p.score > 0).map((p) => ({ name: p.name, score: p.score, at }));
    if (!list.length || this.roundsPlayed === 0) return;
    try {
      this.setHighscores(await this.registry.addScores(list));
    } catch (err) {
      this.log('highscores_failed', { error: String(err) }, 'warn');
    }
  }

  /** Structured log line (visible in Cloudflare Workers Logs / `wrangler tail`). */
  private log(event: string, data: Record<string, unknown> = {}, level: 'info' | 'warn' | 'error' = 'info') {
    const line = JSON.stringify({ lobby: this.code, event, phase: this.phase, ...data });
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.log(line);
  }

  private who(id: string) {
    const p = this.players.get(id);
    return { player: p?.name ?? id, playerId: id };
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }
    const code = new URL(request.url).pathname.split('/').pop()?.toUpperCase() ?? '';

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    let playerId: string | undefined;
    server.addEventListener('message', (ev) => {
      let msg: ClientMsg;
      try {
        if (typeof ev.data !== 'string') return;
        msg = JSON.parse(ev.data) as ClientMsg;
      } catch {
        return;
      }
      try {
        if (msg.t === 'hello') {
          playerId = this.onHello(server, msg, code);
        } else if (msg.t === 'ping') {
          this.send(server, { t: 'pong' });
        } else if (playerId && this.players.get(playerId)?.ws === server) {
          this.handle(playerId, msg);
        }
      } catch (err) {
        this.log('message_failed', { ...(playerId ? this.who(playerId) : {}), type: (msg as { t?: string })?.t, error: String(err) }, 'error');
      }
    });
    const onGone = () => {
      if (playerId) this.onClose(playerId, server);
    };
    server.addEventListener('close', onGone);
    server.addEventListener('error', onGone);

    return new Response(null, { status: 101, webSocket: client });
  }

  // ───────────────────────────── connection handling ─────────────────────────────

  private onHello(ws: WebSocket, msg: Extract<ClientMsg, { t: 'hello' }>, code: string): string | undefined {
    const id = str(msg.id, 64);
    const secret = str(msg.secret, 128);
    if (!id || !secret) return this.fail(ws, 'invalid', 'Invalid hello');

    if (this.initialized && this.players.size === 0) this.reset();

    if (!this.initialized) {
      if (!msg.create) {
        this.code = code;
        this.log('join_unknown_lobby', { playerId: id, name: cleanName(msg.name) }, 'warn');
        return this.fail(ws, 'not_found', 'This lobby does not exist (anymore).');
      }
      this.initialized = true;
      this.code = code;
      this.hostId = id;
      this.log('lobby_created', { playerId: id, name: cleanName(msg.name) });
      void this.loadHighscores();
    } else if (msg.create && !this.players.has(id)) {
      return this.fail(ws, 'code_taken', 'Lobby code already in use');
    }

    if (this.kicked.has(id)) {
      this.log('kicked_player_rejected', { playerId: id }, 'warn');
      return this.fail(ws, 'kicked', 'You were kicked from this lobby.');
    }

    let p = this.players.get(id);
    if (p) {
      if (p.secret !== secret) return this.fail(ws, 'bad_secret', 'Player id already in use');
      if (p.ws && p.ws !== ws) {
        try {
          p.ws.close(4000, 'Replaced by a newer connection');
        } catch {
          /* ignore */
        }
      }
      const offlineMs = p.disconnectedAt ? Date.now() - p.disconnectedAt : 0;
      p.ws = ws;
      p.connected = true;
      p.disconnectedAt = undefined;
      this.log('player_reconnected', { ...this.who(id), offlineMs, library: p.library, tracks: p.tracks.length });
      if (typeof msg.avatar === 'string') p.avatar = msg.avatar.slice(0, 500);
    } else {
      if (this.players.size >= MAX_PLAYERS) return this.fail(ws, 'full', 'Lobby is full');
      p = {
        id,
        secret,
        name: this.uniqueName(cleanName(msg.name)),
        avatar: typeof msg.avatar === 'string' ? msg.avatar.slice(0, 500) : undefined,
        ws,
        connected: true,
        joinedAt: Date.now(),
        score: 0,
        library: 'none',
        loaded: 0,
        total: 0,
        logCount: 0,
        sources: [],
        kinds: [],
        tracks: [],
      };
      this.players.set(id, p);
      this.log('player_joined', { ...this.who(id), players: this.players.size });
    }

    void this.ctx.storage.deleteAlarm();
    if (!this.players.has(this.hostId)) this.hostId = id;
    this.broadcast();
    return id;
  }

  private onClose(id: string, ws: WebSocket) {
    const p = this.players.get(id);
    if (!p || p.ws !== ws) return;
    p.ws = undefined;
    p.connected = false;
    p.disconnectedAt = Date.now();
    this.log('player_disconnected', { ...this.who(id), library: p.library, uploading: !!p.pending });
    if (p.pending) {
      // upload was interrupted; client re-uploads after reconnecting
      p.pending = undefined;
      p.library = p.tracks.length ? 'ready' : 'none';
    } else if (p.library === 'loading' || p.library === 'uploading') {
      p.library = p.tracks.length ? 'ready' : 'none';
    }

    if (id === this.hostId) this.scheduleHostCheck();
    this.afterMembershipChange();

    if (![...this.players.values()].some((x) => x.connected)) {
      void this.ctx.storage.setAlarm(Date.now() + EMPTY_LOBBY_TTL_MS);
    }
  }

  /** Clean-up alarm: the lobby stayed empty for EMPTY_LOBBY_TTL_MS. */
  async alarm() {
    if (this.initialized && ![...this.players.values()].some((p) => p.connected)) this.reset();
  }

  private scheduleHostCheck() {
    if (this.hostTimer) clearTimeout(this.hostTimer);
    this.hostTimer = setTimeout(() => {
      this.hostTimer = undefined;
      const host = this.players.get(this.hostId);
      if (!host || !host.connected) {
        this.reassignHost();
        this.log('host_reassigned', { from: host?.name, ...this.who(this.hostId) });
        this.broadcast();
      }
    }, HOST_GRACE_MS);
  }

  private reassignHost() {
    const candidates = [...this.players.values()].filter((p) => p.connected).sort((a, b) => a.joinedAt - b.joinedAt);
    if (candidates[0]) this.hostId = candidates[0].id;
    else if (!this.players.has(this.hostId)) this.hostId = [...this.players.keys()][0] ?? '';
  }

  private removePlayer(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    this.log('player_removed', { player: p.name, playerId: id, players: this.players.size });
    if (p.ws) {
      try {
        p.ws.close(1000, 'Left lobby');
      } catch {
        /* ignore */
      }
    }
    if (p.tracks.length) this.rebuildIndex();
    this.deleteLibrary(id);
    if (id === this.hostId) this.reassignHost();
    this.afterMembershipChange();
  }

  /** Re-evaluates waiting conditions after someone left or disconnected. */
  private afterMembershipChange() {
    if (this.phase === 'voting') this.checkAllLocked();
    else if (this.phase === 'reveal') this.checkContinue();
    this.broadcast();
  }

  private reset() {
    if (this.initialized) this.log('lobby_reset');
    this.clearTimers();
    this.initialized = false;
    this.phase = 'lobby';
    this.settings = { ...DEFAULT_SETTINGS };
    this.hostId = '';
    this.players.clear();
    this.kicked.clear();
    this.round = undefined;
    this.roundsPlayed = 0;
    this.played.clear();
    this.recentPicks = [];
    this.endReason = undefined;
    this.unguessed = [];
    this.chat = [];
    this.index = { groups: [], playerGroups: new Map() };
    this.taste = { songs: {}, pairs: [] };
    this.wipeStorage();
  }

  private clearTimers() {
    for (const t of [this.voteTimer, this.hostTimer]) if (t) clearTimeout(t);
    this.voteTimer = this.hostTimer = undefined;
  }

  // ───────────────────────────── persistence ─────────────────────────────

  private get sql() {
    return this.ctx.storage.sql;
  }

  private wipeStorage() {
    this.lastSaved = '';
    try {
      this.sql.exec('DELETE FROM meta');
      this.sql.exec('DELETE FROM lib');
    } catch (err) {
      this.log('storage_failed', { op: 'wipe', error: String(err) }, 'error');
    }
    void this.ctx.storage.deleteAlarm();
  }

  /** Saves the game state (cheap; skipped when nothing changed). Called after every broadcast. */
  private persist() {
    if (!this.initialized) return;
    const r = this.round;
    const state: SavedState = {
      v: STATE_VERSION,
      code: this.code,
      phase: this.phase,
      settings: this.settings,
      hostId: this.hostId,
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        secret: p.secret,
        name: p.name,
        avatar: p.avatar,
        joinedAt: p.joinedAt,
        score: p.score,
        disconnectedAt: p.connected ? undefined : p.disconnectedAt,
        label: p.label,
      })),
      kicked: [...this.kicked],
      round: r && {
        number: r.number,
        group: {
          trackIds: r.group.trackIds,
          owners: [...r.group.owners].map(([pid, s]) => [pid, [...s]]),
          tracks: [...r.group.tracks],
        },
        track: r.track,
        endsAt: r.endsAt,
        votes: [...r.votes],
        locked: [...r.locked],
        continued: [...r.continued],
        waitingFor: [...r.waitingFor],
        reveal: r.reveal,
      },
      roundsPlayed: this.roundsPlayed,
      played: [...this.played],
      recentPicks: this.recentPicks,
      endReason: this.endReason,
      unguessed: this.unguessed,
    };
    const json = JSON.stringify(state);
    if (json === this.lastSaved) return;
    try {
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('state', ?)", json);
      this.lastSaved = json;
    } catch (err) {
      this.log('storage_failed', { op: 'state', bytes: json.length, error: String(err) }, 'error');
    }
  }

  private persistLibrary(p: Player) {
    const lib: SavedLibrary = { sources: p.sources, kinds: p.kinds, skipped: p.skipped ?? 0, tracks: p.tracks };
    const json = JSON.stringify(lib);
    try {
      this.ctx.storage.transactionSync(() => {
        this.sql.exec('DELETE FROM lib WHERE player = ?', p.id);
        for (let i = 0, seq = 0; i < json.length; i += LIB_ROW_CHARS, seq++) {
          this.sql.exec('INSERT INTO lib (player, seq, data) VALUES (?, ?, ?)', p.id, seq, json.slice(i, i + LIB_ROW_CHARS));
        }
      });
    } catch (err) {
      this.log('storage_failed', { op: 'library', ...this.who(p.id), bytes: json.length, error: String(err) }, 'error');
    }
  }

  private deleteLibrary(id: string) {
    try {
      this.sql.exec('DELETE FROM lib WHERE player = ?', id);
    } catch (err) {
      this.log('storage_failed', { op: 'delete_library', playerId: id, error: String(err) }, 'error');
    }
  }

  /** Brings a lobby back after the Durable Object was restarted (deploy) or evicted. */
  private restore() {
    let saved: SavedState | undefined;
    const libs = new Map<string, SavedLibrary>();
    try {
      this.sql.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
      this.sql.exec(
        'CREATE TABLE IF NOT EXISTS lib (player TEXT NOT NULL, seq INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (player, seq))',
      );
      const row = this.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'state'").toArray()[0];
      if (!row) return;
      saved = JSON.parse(row.value) as SavedState;
      if (saved.v !== STATE_VERSION) {
        this.wipeStorage();
        return;
      }
      const parts = new Map<string, string[]>();
      for (const r of this.sql.exec<{ player: string; data: string }>('SELECT player, data FROM lib ORDER BY player, seq')) {
        let list = parts.get(r.player);
        if (!list) parts.set(r.player, (list = []));
        list.push(r.data);
      }
      for (const [pid, list] of parts) {
        try {
          libs.set(pid, JSON.parse(list.join('')) as SavedLibrary);
        } catch {
          this.deleteLibrary(pid); // broken library: that player simply uploads again
        }
      }
    } catch (err) {
      this.log('restore_failed', { error: String(err) }, 'error');
      this.wipeStorage();
      return;
    }

    const now = Date.now();
    this.initialized = true;
    this.code = saved.code;
    this.phase = saved.phase;
    this.settings = mergeSettings(DEFAULT_SETTINGS, saved.settings);
    this.hostId = saved.hostId;
    this.kicked = new Set(saved.kicked);
    this.roundsPlayed = saved.roundsPlayed;
    this.played = new Set(saved.played);
    this.recentPicks = saved.recentPicks;
    this.endReason = saved.endReason;
    this.unguessed = saved.unguessed ?? [];
    for (const sp of saved.players) {
      const lib = libs.get(sp.id);
      const tracks = lib?.tracks ?? [];
      this.players.set(sp.id, {
        ...sp,
        connected: false,
        disconnectedAt: sp.disconnectedAt ?? now,
        library: tracks.length ? 'ready' : 'none',
        loaded: tracks.length,
        total: tracks.length,
        skipped: lib?.skipped,
        logCount: 0,
        sources: lib?.sources ?? [],
        kinds: lib?.kinds ?? [],
        tracks,
      });
    }
    this.rebuildIndex();

    const sr = saved.round;
    if (sr) {
      this.round = {
        number: sr.number,
        group: {
          trackIds: sr.group.trackIds,
          owners: new Map(sr.group.owners.map(([pid, s]) => [pid, new Set(s)])),
          tracks: new Map(sr.group.tracks),
        },
        track: sr.track,
        endsAt: sr.endsAt,
        votes: new Map(sr.votes),
        locked: new Set(sr.locked),
        continued: new Set(sr.continued),
        waitingFor: new Set(sr.waitingFor),
        reveal: sr.reveal,
      };
    }
    if (this.phase === 'voting' && this.round) {
      this.round.endsAt = Math.max(this.round.endsAt, now + RESTORE_VOTE_GRACE_MS);
      this.voteTimer = setTimeout(() => this.endVoting(), this.round.endsAt - now + 300);
    } else if ((this.phase === 'voting' || this.phase === 'reveal') && !this.round) {
      this.phase = 'lobby';
    }

    const emptySince = Math.max(...[...this.players.values()].map((p) => p.disconnectedAt ?? now), 0);
    if (!this.players.size || now - emptySince >= EMPTY_LOBBY_TTL_MS) {
      this.reset();
      return;
    }
    void this.ctx.storage.setAlarm(emptySince + EMPTY_LOBBY_TTL_MS);
    this.scheduleHostCheck();
    this.log('lobby_restored', {
      players: this.players.size,
      libraries: libs.size,
      round: this.round?.number,
      poolSize: this.index.groups.length,
    });
  }

  private uniqueName(name: string, exceptId?: string): string {
    const taken = new Set(
      [...this.players.values()].filter((p) => p.id !== exceptId).map((p) => p.name.toLowerCase()),
    );
    if (!taken.has(name.toLowerCase())) return name;
    for (let i = 2; ; i++) {
      const candidate = `${name} ${i}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  // ───────────────────────────── messages ─────────────────────────────

  private handle(id: string, msg: ClientMsg) {
    const p = this.players.get(id)!;
    const isHost = id === this.hostId;

    switch (msg.t) {
      case 'rename': {
        const name = this.uniqueName(cleanName(msg.name), id);
        if (name === p.name) return;
        this.log('player_renamed', { from: p.name, to: name, playerId: id });
        p.name = name;
        break;
      }
      case 'chat': {
        const text = typeof msg.text === 'string' ? msg.text.replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX_LEN) : '';
        if (!text) return;
        const now = Date.now();
        if (now - (p.lastChatAt ?? 0) < 400) return;
        p.lastChatAt = now;
        this.chat.push({ from: id, name: p.name, text, at: now });
        if (this.chat.length > CHAT_KEEP) this.chat.splice(0, this.chat.length - CHAT_KEEP);
        break;
      }
      case 'audio':
        if (!AUDIO_STATUSES.includes(msg.status) || p.audio === msg.status) return;
        p.audio = msg.status;
        break;
      case 'label':
        if (!isLabelChoice(msg.label)) return;
        if (p.label?.hue === msg.label.hue && p.label.pattern === msg.label.pattern) return;
        p.label = { hue: msg.label.hue, pattern: msg.label.pattern };
        break;
      case 'lib_progress': {
        const loaded = Math.max(0, Number(msg.loaded) || 0);
        if (p.library === 'ready' && !p.pending && !(msg.fresh && loaded === 0)) return;
        // Late progress from a failed load must not turn "error" back into "loading";
        // a retry always starts with loaded = 0.
        if (p.library === 'error' && loaded > 0) return;
        if (p.library !== 'loading') {
          p.libStartedAt = Date.now();
          this.log('library_loading', this.who(id));
        }
        p.library = 'loading';
        p.loaded = loaded;
        p.total = Math.max(0, Number(msg.total) || 0);
        p.stage = typeof msg.stage === 'string' ? msg.stage.slice(0, 80) : undefined;
        break;
      }
      case 'lib_error':
        p.library = p.tracks.length ? 'ready' : 'error';
        p.stage = undefined;
        this.log('library_failed', { ...this.who(id), error: String(msg.message).slice(0, 300), loaded: p.loaded, total: p.total }, 'warn');
        break;
      case 'log': {
        if (p.logCount++ >= 500) return;
        const level = msg.level === 'error' || msg.level === 'warn' ? msg.level : 'info';
        let data = '';
        try {
          data = JSON.stringify(msg.data ?? {}).slice(0, 3000);
        } catch {
          /* ignore */
        }
        this.log('client', { ...this.who(id), msg: String(msg.msg).slice(0, 300), data }, level);
        return;
      }
      case 'lib_begin':
        p.sources = Array.isArray(msg.sources)
          ? msg.sources.slice(0, 5000).map((s) => String(s).slice(0, 200))
          : [];
        p.kinds = p.sources.map((name, i) => {
          const k = Array.isArray(msg.kinds) ? msg.kinds[i] : undefined;
          return typeof k === 'string' && KINDS.has(k) ? k : kindOfSource(name);
        });
        p.pending = [];
        p.library = 'uploading';
        p.stage = undefined;
        p.skipped = Math.max(0, Number(msg.skipped) || 0);
        p.loaded = 0;
        p.total = Math.min(Number(msg.total) || 0, MAX_TRACKS_PER_PLAYER);
        break;
      case 'lib_chunk':
        if (!p.pending || !Array.isArray(msg.tracks)) return;
        for (const t of msg.tracks) {
          if (p.pending.length >= MAX_TRACKS_PER_PLAYER) break;
          if (validTrack(t)) p.pending.push(t);
        }
        p.loaded = p.pending.length;
        break;
      case 'lib_end':
        if (!p.pending) return;
        p.tracks = p.pending;
        p.pending = undefined;
        p.library = 'ready';
        p.loaded = p.total = p.tracks.length;
        this.rebuildIndex();
        this.persistLibrary(p);
        this.log('library_ready', {
          ...this.who(id),
          tracks: p.tracks.length,
          sources: p.sources.length,
          perKind: this.countKinds(p),
          skipped: p.skipped,
          tookMs: p.libStartedAt ? Date.now() - p.libStartedAt : undefined,
          poolSize: this.index.groups.length,
        });
        break;
      case 'settings':
        if (!isHost) return this.sendTo(p, 'not_host', 'Only the host can change settings');
        if (this.phase !== 'lobby' && this.phase !== 'finished') return;
      {
        const before = this.settings.sources.join();
        this.settings = mergeSettings(this.settings, msg.settings);
        if (this.settings.sources.join() !== before) this.rebuildIndex();
        this.log('settings_changed', { settings: this.settings, poolSize: this.index.groups.length });
        break;
      }
      case 'peek_top': {
        // Debug view: another player's Spotify top tracks.
        const target = this.players.get(String(msg.id));
        if (!target || !p.ws) return;
        const best = (t: TrackIn) => Math.min(t.tr?.s ?? 99, t.tr?.m ?? 99, t.tr?.l ?? 99);
        const tracks: TopTrack[] = target.tracks
          .filter((t) => t.tr)
          .sort((a, b) => best(a) - best(b))
          .slice(0, 150)
          .map((t) => ({ id: t.i, name: t.n, artists: t.a.map((a) => a[1]), album: t.al, image: t.im, ranks: t.tr! }));
        this.send(p.ws, { t: 'top_tracks', id: target.id, tracks });
        return;
      }
      case 'start':
        if (!isHost) return this.sendTo(p, 'not_host', 'Only the host can start the game');
        if (this.phase !== 'lobby' && this.phase !== 'finished') return;
        this.startGame(p);
        return;
      case 'vote': {
        if (this.phase !== 'voting' || !this.round || this.round.locked.has(id)) return;
        const targets = Array.isArray(msg.targets) ? msg.targets : [];
        const valid = [...new Set(targets.filter((t) => typeof t === 'string' && this.players.has(t)))];
        if (valid.length) this.round.votes.set(id, valid);
        else this.round.votes.delete(id);
        break;
      }
      case 'lock':
        if (this.phase !== 'voting' || !this.round) return;
        this.round.locked.add(id);
        this.checkAllLocked();
        break;
      case 'continue':
        if (this.phase !== 'reveal' || !this.round) return;
        this.round.continued.add(id);
        this.checkContinue();
        break;
      case 'skip_wait':
        if (!isHost) return;
        if (this.phase === 'reveal') this.advance();
        else if (this.phase === 'voting') this.endVoting();
        return;
      case 'kick': {
        if (!isHost || msg.id === id || !this.players.has(msg.id)) return;
        const target = this.players.get(msg.id)!;
        this.kicked.add(msg.id);
        this.log('player_kicked', { by: p.name, ...this.who(msg.id) });
        if (target.ws) this.send(target.ws, { t: 'error', code: 'kicked', message: 'You were kicked from this lobby.' });
        this.removePlayer(msg.id);
        return;
      }
      case 'to_lobby':
        if (!isHost) return;
        this.clearVoteTimer();
        this.phase = 'lobby';
        this.round = undefined;
        this.endReason = undefined;
        void this.loadHighscores();
        break;
      case 'leave':
        this.log('player_left', this.who(id));
        this.removePlayer(id);
        return;
      default:
        return;
    }
    this.broadcast();
  }

  // ───────────────────────────── game flow ─────────────────────────────

  /** Rebuilds the song pool from all libraries, keeping only sources of the enabled kinds. */
  private rebuildIndex() {
    const enabled = new Set(this.settings.sources);
    const libs = new Map<string, { sources: string[]; tracks: TrackIn[] }>();
    for (const p of this.players.values()) {
      if (!p.tracks.length) continue;
      const tracks: TrackIn[] = [];
      for (const t of p.tracks) {
        const src = t.src.filter((s) => enabled.has(p.kinds[s] ?? kindOfSource(p.sources[s] ?? '')));
        if (src.length) tracks.push(src.length === t.src.length ? t : { ...t, src });
      }
      if (tracks.length) libs.set(p.id, { sources: p.sources, tracks });
    }
    this.index = buildIndex(libs);
    this.taste = computeTaste(this.index);
  }

  private countKinds(p: Player): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const t of p.tracks) {
      for (const k of new Set(t.src.map((s) => p.kinds[s]))) counts[k] = (counts[k] ?? 0) + 1;
    }
    return counts;
  }

  private isPlayed(g: SongGroup) {
    return g.trackIds.some((t) => this.played.has(t));
  }

  private startGame(host: Player) {
    this.log('game_started', {
      by: host.name,
      settings: this.settings,
      players: [...this.players.values()].map((p) => ({ name: p.name, library: p.library, tracks: p.tracks.length })),
      poolSize: this.index.groups.length,
    });
    for (const p of this.players.values()) p.score = 0;
    this.roundsPlayed = 0;
    this.recentPicks = [];
    this.endReason = undefined;
    this.unguessed = [];
    if (!this.startRound()) {
      this.sendTo(host, 'no_songs', 'No songs available yet. Wait until at least one library has finished loading.');
      this.phase = 'lobby';
    }
    this.broadcast();
  }

  /** Picks a random player (recently picked ones less likely), then a random unplayed song of theirs. */
  private startRound(): boolean {
    const candidates: { p: Player; groups: number[] }[] = [];
    for (const p of this.players.values()) {
      if (!p.connected || p.library !== 'ready') continue;
      const groups = (this.index.playerGroups.get(p.id) ?? []).filter((gi) => !this.isPlayed(this.index.groups[gi]));
      if (groups.length) candidates.push({ p, groups });
    }
    if (!candidates.length) {
      this.log('no_songs_left', { played: this.played.size, poolSize: this.index.groups.length }, 'warn');
      return false;
    }

    const weights = candidates.map(({ p }) => {
      const ago = this.recentPicks.indexOf(p.id);
      return ago === -1 ? 1 : RECENT_PICK_WEIGHTS[ago];
    });
    const pickIndex = weightedIndex(weights);
    const pick = candidates[pickIndex];
    this.recentPicks = [pick.p.id, ...this.recentPicks.filter((id) => id !== pick.p.id)].slice(0, RECENT_PICK_WEIGHTS.length);
    const group = this.index.groups[pick.groups[shuffleIndex(pick.groups.length)]];
    for (const t of group.trackIds) this.played.add(t);
    const track = group.tracks.get(pick.p.id)!;

    this.round = {
      number: this.roundsPlayed + 1,
      group,
      track,
      endsAt: Date.now() + this.settings.voteSeconds * 1000,
      votes: new Map(),
      locked: new Set(),
      continued: new Set(),
      waitingFor: new Set(),
    };
    this.phase = 'voting';
    this.log('round_started', {
      round: this.round.number,
      pickedFrom: pick.p.name,
      track: `${track.n} – ${track.a.map((a) => a[1]).join(', ')}`,
      trackId: track.i,
      owners: [...group.owners.keys()].map((pid) => this.players.get(pid)?.name ?? pid),
      versions: group.trackIds.length,
      candidates: candidates.length,
      pickChance: Math.round((weights[pickIndex] / weights.reduce((a, b) => a + b, 0)) * 100),
    });
    this.clearVoteTimer();
    this.voteTimer = setTimeout(() => this.endVoting(), this.settings.voteSeconds * 1000 + 300);

    for (const p of this.players.values()) {
      if (p.ws) this.send(p.ws, { t: 'play', round: this.round.number, trackId: track.i });
    }
    return true;
  }

  private clearVoteTimer() {
    if (this.voteTimer) clearTimeout(this.voteTimer);
    this.voteTimer = undefined;
  }

  private checkAllLocked() {
    if (this.phase !== 'voting' || !this.round) return;
    const connected = [...this.players.values()].filter((p) => p.connected);
    if (connected.length && connected.every((p) => this.round!.locked.has(p.id))) this.endVoting();
  }

  private endVoting() {
    const r = this.round;
    if (this.phase !== 'voting' || !r) return;
    this.clearVoteTimer();

    const owners = [...r.group.owners]
      .filter(([pid]) => this.players.has(pid))
      .map(([pid, sources]) => ({ id: pid, sources: [...sources].sort() }));
    const ownerIds = new Set(owners.map((o) => o.id));

    const votes: Record<string, string[]> = {};
    const deltas: Record<string, number> = {};
    for (const [pid, targets] of r.votes) {
      const voter = this.players.get(pid);
      if (!voter) continue;
      const valid = targets.filter((t) => this.players.has(t));
      votes[pid] = valid;
      let delta = 0;
      for (const t of valid) delta += ownerIds.has(t) ? this.settings.correctPoints : -this.settings.wrongPoints;
      deltas[pid] = delta;
      voter.score += delta;
    }

    r.reveal = { owners, votes, deltas };
    const picks = Object.values(votes).flat();
    if (ownerIds.size && picks.length && !picks.some((t) => ownerIds.has(t))) {
      this.unguessed.push({ track: trackInfo(r.track), owners: [...ownerIds] });
    }
    this.log('round_revealed', {
      round: r.number,
      owners: owners.map((o) => this.players.get(o.id)?.name),
      votes: Object.fromEntries(Object.entries(votes).map(([pid, t]) => [this.players.get(pid)?.name ?? pid, t.map((x) => this.players.get(x)?.name ?? x)])),
      deltas: Object.fromEntries(Object.entries(deltas).map(([pid, d]) => [this.players.get(pid)?.name ?? pid, d])),
      endedEarly: Date.now() < r.endsAt,
    });
    r.waitingFor = new Set([...this.players.values()].filter((p) => p.connected).map((p) => p.id));
    this.roundsPlayed = r.number;
    this.phase = 'reveal';
    this.broadcast();
  }

  private checkContinue() {
    const r = this.round;
    if (this.phase !== 'reveal' || !r) return;
    // Nobody online (everyone dropped, e.g. during a deploy): wait instead of starting rounds for no one.
    if (![...this.players.values()].some((p) => p.connected)) return;
    const waiting = [...r.waitingFor].filter((id) => !r.continued.has(id) && this.players.get(id)?.connected);
    if (waiting.length === 0) this.advance();
  }

  private advance() {
    if (this.phase !== 'reveal') return;
    const s = this.settings;
    if (s.mode === 'rounds' && this.roundsPlayed >= s.rounds) return this.finish();
    if (s.mode === 'score' && [...this.players.values()].some((p) => p.score >= s.targetScore)) return this.finish();
    if (!this.startRound()) return this.finish('Out of songs – every song in the pool has been played.');
    this.broadcast();
  }

  private finish(reason?: string) {
    this.log('game_finished', {
      reason,
      rounds: this.roundsPlayed,
      scores: Object.fromEntries([...this.players.values()].map((p) => [p.name, p.score])),
    });
    this.clearVoteTimer();
    this.phase = 'finished';
    this.round = undefined;
    this.endReason = reason;
    this.broadcast();
    void this.submitHighscores();
  }

  // ───────────────────────────── output ─────────────────────────────

  private view(forId: string): LobbyView {
    const r = this.round;
    return {
      code: this.code,
      phase: this.phase,
      settings: this.settings,
      hostId: this.hostId,
      you: forId,
      players: [...this.players.values()]
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((p) => ({
          id: p.id,
          name: p.name,
          avatar: p.avatar,
          connected: p.connected,
          score: p.score,
          library: p.library,
          loaded: p.loaded,
          total: p.total,
          stage: p.library === 'loading' ? p.stage : undefined,
          skipped: p.skipped || undefined,
          hasTop: p.library === 'ready' ? p.tracks.some((t) => t.tr) : undefined,
          audio: p.audio,
          label: p.label,
        })),
      round: r && {
        number: r.number,
        track: trackInfo(r.track),
        endsAt: r.endsAt,
        locked: [...r.locked],
        voting: [...r.votes.keys()],
        myVote: r.votes.get(forId) ?? [],
        myLocked: r.locked.has(forId),
        reveal: r.reveal,
        waitingFor: [...r.waitingFor].filter((id) => !r.continued.has(id) && this.players.get(id)?.connected),
      },
      roundsPlayed: this.roundsPlayed,
      poolSize: this.index.groups.length,
      endReason: this.endReason,
      taste: this.phase === 'lobby' ? { songs: this.taste.songs, pairs: this.taste.pairs } : undefined,
      unguessed: this.phase === 'finished' ? this.unguessed : undefined,
      highscores: this.phase === 'lobby' ? this.highscores : undefined,
      chat: this.chat,
      serverNow: Date.now(),
    };
  }

  private broadcast() {
    for (const p of this.players.values()) {
      if (p.ws) this.send(p.ws, { t: 'state', state: this.view(p.id) });
    }
    this.persist();
  }

  private send(ws: WebSocket, msg: ServerMsg) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* socket already closed */
    }
  }

  private sendTo(p: Player, code: ErrorCode, message: string) {
    if (p.ws) this.send(p.ws, { t: 'error', code, message });
  }

  private fail(ws: WebSocket, code: ErrorCode, message: string): undefined {
    if (code !== 'not_found' && code !== 'kicked') this.log('connection_rejected', { code }, 'warn');
    this.send(ws, { t: 'error', code, message });
    try {
      ws.close(4001, code);
    } catch {
      /* ignore */
    }
    return undefined;
  }
}

/** Pairwise song overlap of everyone in the pool. */
function computeTaste(index: SongIndex): TasteOverlap {
  const songs: Record<string, number> = {};
  for (const [pid, groups] of index.playerGroups) {
    songs[pid] = groups.length;
  }
  const shared = new Map<string, number>();
  for (const g of index.groups) {
    if (g.owners.size < 2) continue;
    const ids = [...g.owners.keys()].sort();
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const key = `${ids[i]}\n${ids[j]}`;
        shared.set(key, (shared.get(key) ?? 0) + 1);
      }
    }
  }
  const pairs = [...shared].map(([key, n]) => {
    const [a, b] = key.split('\n');
    return { a, b, shared: n };
  });
  return { songs, pairs };
}

function mergeSettings(cur: Settings, patch: Partial<Settings> | undefined): Settings {
  const next = { ...cur };
  if (!patch || typeof patch !== 'object') return next;
  if (patch.mode === 'rounds' || patch.mode === 'score') next.mode = patch.mode;
  if (Array.isArray(patch.sources)) {
    const wanted = new Set<unknown>(patch.sources);
    next.sources = SOURCE_KINDS.map((k) => k.kind).filter((k) => wanted.has(k));
  }
  for (const key of Object.keys(SETTINGS_LIMITS) as (keyof typeof SETTINGS_LIMITS)[]) {
    const v = Number(patch[key]);
    if (patch[key] === undefined || !Number.isFinite(v)) continue;
    const [min, max] = SETTINGS_LIMITS[key];
    next[key] = Math.round(Math.min(max, Math.max(min, v)));
  }
  return next;
}

function trackInfo(t: TrackIn): TrackInfo {
  return { id: t.i, name: t.n, artists: t.a.map((a) => a[1]), album: t.al, image: t.im };
}
