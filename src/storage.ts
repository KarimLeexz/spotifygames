/** Tiny localStorage wrapper that never throws (private mode, disabled storage, quota...). */
export function load<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function save(key: string, value: unknown) {
  try {
    if (value === null || value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export function randomString(length: number, alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

export interface PlayerIdentity {
  id: string;
  secret: string;
}

export function playerIdentity(): PlayerIdentity {
  let p = load<PlayerIdentity>('sg.player');
  if (!p?.id || !p?.secret) {
    p = { id: randomString(16), secret: randomString(32) };
    save('sg.player', p);
  }
  return p;
}
