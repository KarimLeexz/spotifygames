import { songKey } from '../../shared/matching';
import { TOP_SOURCE, type SourceKind, type TopRanks, type TrackIn } from '../../shared/protocol';
import { allPages, apiStats, pool, spotify, SpotifyError } from './api';

export interface Profile {
  id: string;
  name: string;
  avatar?: string;
}

interface Image {
  url: string;
  width?: number | null;
}
interface ArtistRef {
  id: string | null;
  name: string;
}
interface TrackObj {
  id: string | null;
  name: string;
  type?: string;
  is_local?: boolean;
  /** Only present when requested with a market; false = greyed out in the user's country. */
  is_playable?: boolean;
  duration_ms: number;
  artists: ArtistRef[];
  external_ids?: { isrc?: string };
  album?: { name: string; images?: Image[] };
}
interface AlbumObj {
  id: string;
  name: string;
  images?: Image[];
  tracks?: { items: TrackObj[]; total: number };
}
interface PlaylistObj {
  id: string;
  name: string;
  collaborative: boolean;
  owner?: { id: string };
  /** Spotify renamed the track count container from `tracks` to `items` in 2026; support both. */
  items?: { total: number };
  tracks?: { total: number };
}
interface PlaylistItem {
  item?: TrackObj | null;
  track?: TrackObj | null;
  is_local?: boolean;
  added_by?: { id?: string } | null;
}

export class NotRegisteredError extends Error {}

export async function fetchProfile(): Promise<Profile> {
  try {
    const me = await spotify<{ id: string; display_name?: string | null; images?: Image[] }>('/me');
    return { id: me.id, name: me.display_name || me.id, avatar: pickImage(me.images, 64) };
  } catch (err) {
    if (err instanceof SpotifyError && err.status === 403) {
      throw new NotRegisteredError(
        'Your Spotify account is not registered for this app yet. Pick another app, request access, or use your own developer app.',
      );
    }
    throw err;
  }
}

function pickImage(images: Image[] | undefined, target: number): string | undefined {
  if (!images?.length) return undefined;
  const sorted = [...images].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  return (sorted.find((i) => (i.width ?? 0) >= target) ?? sorted[sorted.length - 1]).url;
}

export interface Library {
  /** Display names, e.g. "Liked Songs", "Album · X", "Playlist · Y" */
  sources: string[];
  /** Kind of each entry in `sources` */
  kinds: SourceKind[];
  tracks: TrackIn[];
  /** Estimated number of tracks that could not be loaded (skipped pages). */
  skipped: number;
  /** Whether the Spotify top tracks could be loaded. */
  hasTop: boolean;
}

export type ProgressFn = (loaded: number, total: number, stage: string) => void;
export type LogFn = (level: 'info' | 'warn' | 'error', msg: string, data?: Record<string, unknown>) => void;

/** Give up when more than this share of pages failed. */
const MAX_FAILED_SHARE = 0.2;

/** Lets Spotify relink tracks to versions available in the user's country and report `is_playable`. */
const MARKET = 'market=from_token';

const TOP_RANGES = [
  { kind: 'top_short', range: 'short_term', key: 's' },
  { kind: 'top_medium', range: 'medium_term', key: 'm' },
  { kind: 'top_long', range: 'long_term', key: 'l' },
] as const satisfies readonly { kind: keyof typeof TOP_SOURCE; range: string; key: keyof TopRanks }[];

/**
 * Collects liked songs, all tracks of saved albums, all tracks of own playlists, the tracks the
 * user added to collaborative playlists and the user's top tracks (4 weeks / 6 months / 1 year).
 * Spotify does not expose items of merely followed playlists. Tracks that are not playable in the
 * user's country are dropped. Single failing pages are skipped (and reported) instead of failing
 * the whole library.
 */
export async function fetchLibrary(me: Profile, onProgress: ProgressFn, log: LogFn = () => {}): Promise<Library> {
  const t0 = performance.now();
  const sources: string[] = [];
  const kinds: SourceKind[] = [];
  const byId = new Map<string, TrackIn>();
  let loaded = 0;
  let total = 0;
  let stage = 'Starting';
  let pagesOk = 0;
  let pagesFailed = 0;
  let skipped = 0;
  let unplayable = 0;
  let othersInCollab = 0;
  let lastError: unknown = null;
  const report = () => onProgress(loaded, Math.max(total, loaded), stage);
  const addSource = (name: string, kind: SourceKind) => {
    kinds.push(kind);
    return sources.push(name) - 1;
  };

  const pageFailed = (what: string, estimatedTracks: number) => (err: unknown) => {
    pagesFailed++;
    skipped += estimatedTracks;
    lastError = err;
    log('warn', `page failed: ${what}`, {
      status: err instanceof SpotifyError ? err.status : undefined,
      error: (err as Error)?.message,
    });
  };

  const add = (t: TrackObj | null | undefined, source: number, album?: { name: string; images?: Image[] }): TrackIn | undefined => {
    if (!t || !t.id || t.is_local || (t.type && t.type !== 'track')) return;
    if (t.is_playable === false) {
      unplayable++;
      return;
    }
    const existing = byId.get(t.id);
    if (existing) {
      if (!existing.src.includes(source)) existing.src.push(source);
      if (!existing.s && t.external_ids?.isrc) existing.s = t.external_ids.isrc.toUpperCase();
      if (!existing.im) existing.im = pickImage((t.album ?? album)?.images, 300);
      return existing;
    }
    const alb = t.album ?? album;
    const artists = (t.artists ?? []).map((a) => [a.id ?? '', a.name] as [string, string]);
    const track: TrackIn = {
      i: t.id,
      n: t.name,
      a: artists,
      d: t.duration_ms,
      s: t.external_ids?.isrc?.toUpperCase() || undefined,
      al: alb?.name ?? '',
      im: pickImage(alb?.images, 300),
      k: songKey(t.name, artists.map((a) => a[1]), alb?.name ?? ''),
      src: [source],
    };
    byId.set(t.id, track);
    return track;
  };

  // Overview requests first, so the progress bar knows the total.
  stage = 'Reading library overview';
  report();
  const [likedFirst, albums, playlists] = await Promise.all([
    spotify<{ total: number }>(`/me/tracks?limit=1&${MARKET}`),
    allPages<{ album: AlbumObj }>(`/me/albums?${MARKET}`, 50),
    allPages<PlaylistObj>('/me/playlists', 50),
  ]);
  const ownPlaylists = playlists.filter((p) => p && (p.owner?.id === me.id || p.collaborative));
  const likedTotal = likedFirst?.total ?? 0;
  total =
    likedTotal +
    albums.reduce((n, a) => n + (a.album?.tracks?.total ?? 0), 0) +
    ownPlaylists.reduce((n, p) => n + ((p.items ?? p.tracks)?.total ?? 0), 0) +
    TOP_RANGES.length * 50;
  log('info', 'library overview', {
    liked: likedTotal,
    albums: albums.length,
    playlists: playlists.length,
    ownPlaylists: ownPlaylists.filter((p) => !p.collaborative).length,
    collabPlaylists: ownPlaylists.filter((p) => p.collaborative).length,
    expectedItems: total,
  });

  // Top tracks (small, so first)
  stage = 'Top songs';
  report();
  let hasTop = true;
  for (const { kind, range, key } of TOP_RANGES) {
    const src = addSource(TOP_SOURCE[kind], kind);
    try {
      const page = await spotify<{ items: TrackObj[] }>(`/me/top/tracks?time_range=${range}&limit=50&${MARKET}`);
      pagesOk++;
      (page?.items ?? []).forEach((t, rank) => {
        const track = add(t, src);
        if (track) track.tr = { ...track.tr, [key]: rank + 1 };
      });
      loaded += page?.items?.length ?? 0;
    } catch (err) {
      // Not counted as a failed page: the game works fine without top tracks.
      hasTop = false;
      log('warn', `top tracks failed (${range})`, {
        status: err instanceof SpotifyError ? err.status : undefined,
        error: (err as Error)?.message,
      });
    }
    report();
  }

  // Liked songs
  stage = 'Liked Songs';
  report();
  const liked = addSource('Liked Songs', 'liked');
  await allPages<{ track: TrackObj }>(`/me/tracks?${MARKET}`, 50, {
    onPage: (items) => {
      pagesOk++;
      for (const it of items) add(it.track, liked);
      loaded += items.length;
      report();
    },
    onPageError: pageFailed('liked songs', 50),
  });

  // Saved albums (all tracks)
  let albumsDone = 0;
  stage = `Albums 0 / ${albums.length}`;
  report();
  await pool(albums, 4, async ({ album }) => {
    if (!album) return;
    const src = addSource(`Album · ${album.name}`, 'album');
    const first = album.tracks?.items ?? [];
    for (const t of first) add(t, src, album);
    loaded += first.length;
    const totalTracks = album.tracks?.total ?? first.length;
    for (let offset = first.length; offset < totalTracks; offset += 50) {
      try {
        const page = await spotify<{ items: TrackObj[] }>(`/albums/${album.id}/tracks?limit=50&offset=${offset}&${MARKET}`);
        pagesOk++;
        for (const t of page?.items ?? []) add(t, src, album);
        loaded += page?.items?.length ?? 0;
      } catch (err) {
        pageFailed(`album "${album.name}"`, Math.min(50, totalTracks - offset))(err);
      }
    }
    stage = `Albums ${++albumsDone} / ${albums.length}`;
    report();
  });

  // Own playlists (all tracks) + collaborative playlists (only tracks the user added)
  let playlistsDone = 0;
  stage = `Playlists 0 / ${ownPlaylists.length}`;
  report();
  await pool(ownPlaylists, 3, async (pl) => {
    const src = addSource(`Playlist · ${pl.name}`, pl.collaborative ? 'collab' : 'playlist');
    await allPages<PlaylistItem>(`/playlists/${pl.id}/items?${MARKET}`, 50, {
      onPage: (items) => {
        pagesOk++;
        for (const it of items) {
          // Unknown adder (field missing) counts as the user's own addition.
          if (pl.collaborative && it?.added_by?.id && it.added_by.id !== me.id) {
            othersInCollab++;
            continue;
          }
          add(it?.item ?? it?.track, src);
        }
        loaded += items.length;
        report();
      },
      onPageError: pageFailed(`playlist "${pl.name}"`, 50),
    });
    stage = `Playlists ${++playlistsDone} / ${ownPlaylists.length}`;
    report();
  });

  const pages = pagesOk + pagesFailed;
  const durationMs = Math.round(performance.now() - t0);
  const tracks = [...byId.values()];
  log(pagesFailed ? 'warn' : 'info', 'library loaded', {
    uniqueTracks: byId.size,
    items: loaded,
    pages,
    pagesFailed,
    skippedEstimate: skipped,
    unplayable,
    othersInCollab,
    hasTop,
    topTracks: tracks.filter((t) => t.tr).length,
    durationMs,
    ...apiStats,
  });
  if (pagesFailed && (pagesFailed > pages * MAX_FAILED_SHARE || byId.size === 0)) {
    throw lastError instanceof Error ? lastError : new Error('Too many Spotify requests failed');
  }
  return { sources, kinds, tracks, skipped, hasTop };
}
