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

let rateLimitListener: ((seconds: number) => void) | null = null;

/** Counters for diagnostics (sent to the server log after loading a library). */
export const apiStats = {
  requests: 0,
  rateLimited: 0,
  rateLimitWaitS: 0,
  retried403: 0,
  networkRetries: 0,
  serverErrors: 0,
};

/** Gets notified whenever Spotify asks us to slow down (HTTP 429). */
export function setRateLimitListener(fn: ((seconds: number) => void) | null) {
  rateLimitListener = fn;
}

/** Calls the Spotify Web API with auth, 401 refresh, 429 back-off and retries on 5xx. */
export async function spotify<T>(pathOrUrl: string, init: RequestInit = {}): Promise<T> {
  const url = pathOrUrl.startsWith('http') ? pathOrUrl : `https://api.spotify.com/v1${pathOrUrl}`;
  let refreshed = false;

  for (let attempt = 0; ; attempt++) {
    const token = await getAccessToken();
    if (!token) throw new SpotifyError('Not logged in to Spotify', 401);
    let res: Response;
    apiStats.requests++;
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
        apiStats.networkRetries++;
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
      const wait = Math.min(Number(res.headers.get('Retry-After')) || 2, 120);
      apiStats.rateLimited++;
      apiStats.rateLimitWaitS += wait;
      rateLimitListener?.(wait);
      await sleep(wait * 1000 + Math.random() * 500);
      continue;
    }
    if (res.status >= 500 && attempt < 3) {
      apiStats.serverErrors++;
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
      // Spotify sporadically answers 403 "user not registered" for users that ARE registered
      // (e.g. shortly after being added in the dashboard). Retry a few times before giving up.
      if (res.status === 403 && attempt < 3 && /regist/i.test(msg)) {
        apiStats.retried403++;
        console.warn(`[spotify] 403 "${msg}" on ${url}, retrying`);
        await sleep(2000 * (attempt + 1) + Math.random() * 500);
        continue;
      }
      throw new SpotifyError(msg, res.status);
    }
    return data as T;
  }
}

/** Runs async jobs with limited parallelism. Stops starting new jobs after the first failure. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  let failed = false;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (!failed && next < items.length) {
      const i = next++;
      try {
        results[i] = await fn(items[i]);
      } catch (err) {
        failed = true;
        throw err;
      }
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

export interface PageOptions<T> {
  onPage?: (items: T[]) => void;
  /** If set, a failing page is reported here and skipped instead of failing everything. */
  onPageError?: (err: unknown) => void;
}

/** Fetches all pages of a paged endpoint (first page sequentially, the rest in parallel). */
export async function allPages<T>(path: string, limit: number, opts: PageOptions<T> = {}): Promise<T[]> {
  const sep = path.includes('?') ? '&' : '?';
  const fetchPage = async (offset: number): Promise<Paging<T> | null> => {
    try {
      const page = await spotify<Paging<T>>(`${path}${sep}limit=${limit}&offset=${offset}`);
      opts.onPage?.(page?.items ?? []);
      return page;
    } catch (err) {
      if (!opts.onPageError) throw err;
      opts.onPageError(err);
      return null;
    }
  };
  const first = await fetchPage(0);
  const out: T[] = [...(first?.items ?? [])];
  const total = first?.total ?? 0;
  const offsets: number[] = [];
  for (let o = limit; o < total; o += limit) offsets.push(o);
  const pages = await pool(offsets, 4, fetchPage);
  for (const p of pages) out.push(...(p?.items ?? []));
  return out;
}
