import type { ClientMsg, ErrorCode, LobbyView, ServerMsg, TopTrack } from '../../shared/protocol';
import { WS_URL } from '../env';
import type { PlayerIdentity } from '../storage';

/** 'offline': still retrying, but long enough (or the browser is offline) that the player should know. */
export type ConnStatus = 'connecting' | 'open' | 'reconnecting' | 'offline' | 'closed';

const FATAL: ErrorCode[] = ['not_found', 'code_taken', 'kicked', 'bad_secret', 'full'];

export interface LobbyHandlers {
  onState(state: LobbyView): void;
  onPlay(round: number, trackId: string): void;
  onError(code: ErrorCode, message: string, fatal: boolean): void;
  onStatus(status: ConnStatus): void;
  onTopTracks?(playerId: string, tracks: TopTrack[]): void;
}

/** WebSocket connection to a lobby with automatic reconnect and keep-alive. */
export class LobbyClient {
  private ws?: WebSocket;
  private retry = 0;
  private stopped = false;
  private pingTimer?: ReturnType<typeof setInterval>;
  private retryTimer?: ReturnType<typeof setTimeout>;
  /** Increments with every new socket; lets long tasks (uploads) detect reconnects. */
  epoch = 0;

  constructor(
    readonly code: string,
    private readonly identity: PlayerIdentity,
    private profile: { name: string; avatar?: string },
    private create: boolean,
    private readonly handlers: LobbyHandlers,
  ) {
    this.connect();
    window.addEventListener('online', this.onOnline);
  }

  private onOnline = () => this.retryNow();

  /** Skip the backoff wait and try to reconnect right away. */
  retryNow() {
    if (this.stopped || this.ws?.readyState === WebSocket.OPEN || this.ws?.readyState === WebSocket.CONNECTING) return;
    clearTimeout(this.retryTimer);
    this.connect();
  }

  private lostStatus(): ConnStatus {
    return this.retry >= 3 || !navigator.onLine ? 'offline' : 'reconnecting';
  }

  private connect() {
    if (this.stopped) return;
    this.handlers.onStatus(this.retry === 0 ? 'connecting' : this.lostStatus());
    const ws = new WebSocket(`${WS_URL}/ws/${encodeURIComponent(this.code)}`);
    this.ws = ws;
    this.epoch++;

    ws.onopen = () => {
      this.retry = 0;
      this.send({
        t: 'hello',
        id: this.identity.id,
        secret: this.identity.secret,
        name: this.profile.name,
        avatar: this.profile.avatar,
        create: this.create,
      });
      this.handlers.onStatus('open');
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => this.send({ t: 'ping' }), 25_000);
    };

    ws.onmessage = (ev) => {
      let msg: ServerMsg;
      try {
        msg = JSON.parse(String(ev.data)) as ServerMsg;
      } catch {
        return;
      }
      if (msg.t === 'state') {
        // Once the lobby exists we must never try to "create" it again on reconnect.
        this.create = false;
        this.handlers.onState(msg.state);
      } else if (msg.t === 'play') this.handlers.onPlay(msg.round, msg.trackId);
      else if (msg.t === 'top_tracks') this.handlers.onTopTracks?.(msg.id, msg.tracks);
      else if (msg.t === 'error') {
        const fatal = FATAL.includes(msg.code);
        if (fatal) this.stop();
        this.handlers.onError(msg.code, msg.message, fatal);
      }
    };

    ws.onclose = () => {
      clearInterval(this.pingTimer);
      if (this.ws !== ws || this.stopped) return;
      this.retry++;
      this.handlers.onStatus(this.lostStatus());
      const delay = Math.min(10_000, 500 * 2 ** (this.retry - 1)) + Math.random() * 300;
      this.retryTimer = setTimeout(() => this.connect(), delay);
    };
    ws.onerror = () => {
      /* onclose follows */
    };
  }

  get isOpen() {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  send(msg: ClientMsg): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  stop() {
    this.stopped = true;
    clearInterval(this.pingTimer);
    clearTimeout(this.retryTimer);
    window.removeEventListener('online', this.onOnline);
    this.handlers.onStatus('closed');
    try {
      this.ws?.close(1000);
    } catch {
      /* ignore */
    }
  }
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomLobbyCode(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}
