import { getAccessToken } from './auth';

export class SpotifyError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Calls the Spotify Web API with auth, 401 refresh, 429 back-off and retries on 5xx. */
export async function spotify<T>(pathOrUrl: string, init: RequestInit = {}): Promise<T> {
  const url = pathOrUrl.startsWith('http') ? pathOrUrl : `https://api.spotify.com/v1${pathOrUrl}`;
  let refreshed = false;

  for (let attempt = 0; ; attempt++) {
    const token = await getAccessToken();
    if (!token) throw new SpotifyError('Not logged in to Spotify', 401);
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
          ...init.headers,
        },
      });
    } catch (err) {
      if (attempt < 3) {
        await sleep(1000 * (attempt + 1));
        continue;
      }
      throw new SpotifyError(`Network error: ${(err as Error).message}`, 0);
    }

    if (res.status === 401 && !refreshed) {
      refreshed = true;
      await getAccessToken(true);
      continue;
    }
    if (res.status === 429 && attempt < 8) {
      const wait = Number(res.headers.get('Retry-After')) || 2;
      await sleep(Math.min(wait, 30) * 1000 + Math.random() * 500);
      continue;
    }
    if (res.status >= 500 && attempt < 3) {
      await sleep(1000 * (attempt + 1));
      continue;
    }
    if (res.status === 204 || res.status === 202) return undefined as T;

    const text = await res.text();
    let data: unknown = undefined;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      /* non-JSON body */
    }
    if (!res.ok) {
      const msg =
        (data as { error?: { message?: string } } | undefined)?.error?.message ?? (text || `Spotify request failed (${res.status})`);
      throw new SpotifyError(msg, res.status);
    }
    return data as T;
  }
}

/** Runs async jobs with limited parallelism. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

export interface Paging<T> {
  items: T[];
  total: number;
  next: string | null;
}

/** Fetches all pages of a paged endpoint (first page sequentially, the rest in parallel). */
export async function allPages<T>(path: string, limit: number, onPage?: (items: T[]) => void): Promise<T[]> {
  const sep = path.includes('?') ? '&' : '?';
  const first = await spotify<Paging<T>>(`${path}${sep}limit=${limit}&offset=0`);
  const out: T[] = [...(first?.items ?? [])];
  onPage?.(first?.items ?? []);
  const total = first?.total ?? 0;
  const offsets: number[] = [];
  for (let o = limit; o < total; o += limit) offsets.push(o);
  const pages = await pool(offsets, 4, async (o) => {
    const page = await spotify<Paging<T>>(`${path}${sep}limit=${limit}&offset=${o}`);
    onPage?.(page?.items ?? []);
    return page?.items ?? [];
  });
  for (const p of pages) out.push(...p);
  return out;
}
