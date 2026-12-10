import type { Library } from './library';

/**
 * Caches a player's loaded library in IndexedDB, so a page reload doesn't fetch everything
 * from Spotify again (that's what runs into Spotify's rate limit).
 *
 * Bump VERSION whenever the shape of `Library`/`TrackIn` or the matching key changes.
 */
const VERSION = 1;
const MAX_AGE_MS = 12 * 60 * 60_000;
const DB = 'sg-cache';
const STORE = 'libraries';

interface Entry {
  version: number;
  savedAt: number;
  lib: Library;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

/** Returns the cached library and its age, or null if there is none (or it is too old). */
export async function loadCachedLibrary(userId: string): Promise<{ lib: Library; ageMs: number } | null> {
  try {
    const entry = await run<Entry | undefined>('readonly', (s) => s.get(userId));
    if (!entry || entry.version !== VERSION) return null;
    const ageMs = Date.now() - entry.savedAt;
    return ageMs >= 0 && ageMs < MAX_AGE_MS ? { lib: entry.lib, ageMs } : null;
  } catch {
    return null;
  }
}

export async function saveCachedLibrary(userId: string, lib: Library): Promise<void> {
  try {
    await run('readwrite', (s) => s.put({ version: VERSION, savedAt: Date.now(), lib } satisfies Entry, userId));
  } catch {
    /* private mode / quota: just don't cache */
  }
}

export async function clearCachedLibrary(userId: string): Promise<void> {
  try {
    await run('readwrite', (s) => s.delete(userId));
  } catch {
    /* ignore */
  }
}
