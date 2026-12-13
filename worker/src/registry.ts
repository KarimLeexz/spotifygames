import { DurableObject } from 'cloudflare:workers';
import { BUILT_IN_APPS } from '../../shared/config';
import { HIGHSCORE_SHOWN, type AccessStatus, type AdminEntry, type HighScore } from '../../shared/protocol';

interface Entry {
  id: string;
  /** Secret token kept by the requesting browser to poll its status. */
  token?: string;
  name: string;
  /** Only stored while pending; deleted once the admin registered the user. */
  email?: string;
  clientId: string;
  status: 'pending' | 'active';
  createdAt: number;
}

const MAX_PENDING = 50;

function randomHex(bytes: number): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const log = (event: string, data: Record<string, unknown> = {}) => console.log(JSON.stringify({ registry: true, event, ...data }));

const appIndexOf = (clientId: string) => BUILT_IN_APPS.findIndex((a) => a.clientId === clientId);

/** Singleton durable object that tracks which friend is (to be) registered on which built-in app. */
export class Registry extends DurableObject<Env> {
  private async load(): Promise<Entry[]> {
    return (await this.ctx.storage.get<Entry[]>('entries')) ?? [];
  }

  private async save(entries: Entry[]) {
    await this.ctx.storage.put('entries', entries);
  }

  private freeApp(entries: Entry[]): string | undefined {
    for (const app of BUILT_IN_APPS) {
      const used = entries.filter((e) => e.clientId === app.clientId).length;
      if (used < app.capacity) return app.clientId;
    }
    return undefined;
  }

  private toStatus(e: Entry | undefined): AccessStatus {
    if (!e) return { status: 'unknown' };
    return { status: e.status, appIndex: appIndexOf(e.clientId), clientId: e.clientId, name: e.name };
  }

  async request(name: string, email: string): Promise<{ token: string; status: AccessStatus } | { error: string }> {
    const entries = await this.load();
    const existing = entries.find((e) => e.status === 'pending' && e.email?.toLowerCase() === email.toLowerCase());
    if (existing?.token) return { token: existing.token, status: this.toStatus(existing) };

    if (entries.filter((e) => e.status === 'pending').length >= MAX_PENDING) {
      return { error: 'Too many pending requests. Ask the admin to process them first.' };
    }
    const clientId = this.freeApp(entries);
    if (!clientId) return { error: 'All app slots are full. Use your own Spotify app instead.' };

    const entry: Entry = {
      id: randomHex(8),
      token: randomHex(24),
      name,
      email,
      clientId,
      status: 'pending',
      createdAt: Date.now(),
    };
    entries.push(entry);
    await this.save(entries);
    log('access_requested', { name, app: appIndexOf(clientId) + 1 });
    return { token: entry.token!, status: this.toStatus(entry) };
  }

  async status(token: string): Promise<AccessStatus> {
    const entries = await this.load();
    return this.toStatus(entries.find((e) => e.token === token));
  }

  async list(): Promise<{ entries: AdminEntry[]; apps: { clientId: string; label: string; capacity: number; used: number }[] }> {
    const entries = await this.load();
    return {
      entries: entries.map((e) => ({
        id: e.id,
        name: e.name,
        email: e.email,
        appIndex: appIndexOf(e.clientId),
        status: e.status,
        createdAt: e.createdAt,
      })),
      apps: BUILT_IN_APPS.map((a) => ({
        ...a,
        used: entries.filter((e) => e.clientId === a.clientId).length,
      })),
    };
  }

  /** Admin registered the user in the Spotify dashboard: activate and forget the e-mail address. */
  async markDone(id: string): Promise<boolean> {
    const entries = await this.load();
    const e = entries.find((x) => x.id === id);
    if (!e) return false;
    e.status = 'active';
    delete e.email;
    await this.save(entries);
    log('access_granted', { name: e.name, app: appIndexOf(e.clientId) + 1 });
    return true;
  }

  async remove(id: string): Promise<boolean> {
    const entries = await this.load();
    const next = entries.filter((x) => x.id !== id);
    if (next.length === entries.length) return false;
    await this.save(next);
    log('access_removed', { name: entries.find((x) => x.id === id)?.name });
    return true;
  }

  /** Records a user that is already registered on an app (e.g. added before this page existed). */
  async add(name: string, appIndex: number): Promise<boolean> {
    const app = BUILT_IN_APPS[appIndex];
    if (!app) return false;
    const entries = await this.load();
    entries.push({ id: randomHex(8), name, clientId: app.clientId, status: 'active', createdAt: Date.now() });
    await this.save(entries);
    return true;
  }

  // ── high scores (all lobbies) ──

  async topScores(): Promise<HighScore[]> {
    await this.seedScores();
    return ((await this.ctx.storage.get<HighScore[]>('highscores')) ?? []).slice(0, HIGHSCORE_SHOWN);
  }

  /** Scores from before the tracker existed; each one is added exactly once. */
  private async seedScores() {
    const seeds: { key: string; entry: HighScore }[] = [{ key: 'seed:khalil-136', entry: { name: 'Khalil', score: 136, at: Date.UTC(2026, 11, 12) } }];
    for (const { key, entry } of seeds) {
      if (await this.ctx.storage.get(key)) continue;
      await this.ctx.storage.put(key, true);
      await this.addScores([entry]);
    }
  }

  /** Adds the final scores of a finished game; returns the new top list. */
  async addScores(list: HighScore[]): Promise<HighScore[]> {
    await this.seedScores();
    const all = (await this.ctx.storage.get<HighScore[]>('highscores')) ?? [];
    const next = [...all, ...list]
      .sort((a, b) => b.score - a.score || a.at - b.at)
      .slice(0, 20);
    await this.ctx.storage.put('highscores', next);
    const top = next.slice(0, HIGHSCORE_SHOWN);
    log('highscores_updated', { added: list.length, top: top.map((h) => `${h.name} ${h.score}`) });
    return top;
  }

  async move(id: string, appIndex: number): Promise<boolean> {
    const app = BUILT_IN_APPS[appIndex];
    const entries = await this.load();
    const e = entries.find((x) => x.id === id);
    if (!app || !e) return false;
    e.clientId = app.clientId;
    await this.save(entries);
    return true;
  }
}
