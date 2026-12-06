import { songKey } from '../../shared/matching';
import type { TrackIn } from '../../shared/protocol';
import { allPages, pool, spotify, SpotifyError } from './api';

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
}

export class NotRegisteredError extends Error {}

export async function fetchProfile(): Promise<Profile> {
  try {
    const me = await spotify<{ id: string; display_name?: string | null; images?: Image[] }>('/me');
    return { id: me.id, name: me.display_name || me.id, avatar: pickImage(me.images, 64) };
  } catch (err) {
    if (err instanceof SpotifyError && err.status === 403) {
      throw new NotRegisteredError(
        'Your Spotify account is not registered for this app yet. Pick another app, request access, or use your own app.',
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
  sources: string[];
  tracks: TrackIn[];
}

export type ProgressFn = (loaded: number, total: number) => void;

/**
 * Collects liked songs, all tracks of saved albums and all tracks of playlists the user
 * owns or collaborates on (Spotify does not expose items of merely followed playlists).
 */
export async function fetchLibrary(me: Profile, onProgress: ProgressFn): Promise<Library> {
  const sources: string[] = [];
  const byId = new Map<string, TrackIn>();
  let loaded = 0;
  let total = 0;
  const report = () => onProgress(loaded, Math.max(total, loaded));

  const add = (t: TrackObj | null | undefined, source: number, album?: { name: string; images?: Image[] }) => {
    if (!t || !t.id || t.is_local || (t.type && t.type !== 'track')) return;
    const existing = byId.get(t.id);
    if (existing) {
      if (!existing.src.includes(source)) existing.src.push(source);
      if (!existing.s && t.external_ids?.isrc) existing.s = t.external_ids.isrc.toUpperCase();
      return;
    }
    const alb = t.album ?? album;
    const artists = (t.artists ?? []).map((a) => [a.id ?? '', a.name] as [string, string]);
    byId.set(t.id, {
      i: t.id,
      n: t.name,
      a: artists,
      d: t.duration_ms,
      s: t.external_ids?.isrc?.toUpperCase() || undefined,
      al: alb?.name ?? '',
      im: pickImage(alb?.images, 300),
      k: songKey(t.name, artists.map((a) => a[1]), alb?.name ?? ''),
      src: [source],
    });
  };

  // Overview requests first, so the progress bar knows the total.
  const [likedFirst, albums, playlists] = await Promise.all([
    spotify<{ total: number }>('/me/tracks?limit=1'),
    allPages<{ album: AlbumObj }>('/me/albums', 50),
    allPages<PlaylistObj>('/me/playlists', 50),
  ]);
  const ownPlaylists = playlists.filter((p) => p && (p.owner?.id === me.id || p.collaborative));
  total =
    (likedFirst?.total ?? 0) +
    albums.reduce((n, a) => n + (a.album?.tracks?.total ?? 0), 0) +
    ownPlaylists.reduce((n, p) => n + ((p.items ?? p.tracks)?.total ?? 0), 0);
  report();

  // Liked songs
  const liked = sources.push('Liked Songs') - 1;
  await allPages<{ track: TrackObj }>('/me/tracks', 50, (items) => {
    for (const it of items) add(it.track, liked);
    loaded += items.length;
    report();
  });

  // Saved albums (all tracks)
  await pool(albums, 4, async ({ album }) => {
    if (!album) return;
    const src = sources.push(`Album · ${album.name}`) - 1;
    const first = album.tracks?.items ?? [];
    for (const t of first) add(t, src, album);
    loaded += first.length;
    report();
    const totalTracks = album.tracks?.total ?? first.length;
    for (let offset = first.length; offset < totalTracks; offset += 50) {
      const page = await spotify<{ items: TrackObj[] }>(`/albums/${album.id}/tracks?limit=50&offset=${offset}`);
      for (const t of page?.items ?? []) add(t, src, album);
      loaded += page?.items?.length ?? 0;
      report();
    }
  });

  // Own + collaborative playlists
  await pool(ownPlaylists, 3, async (pl) => {
    const src = sources.push(`Playlist · ${pl.name}`) - 1;
    try {
      await allPages<PlaylistItem>(`/playlists/${pl.id}/items`, 50, (items) => {
        for (const it of items) add(it?.item ?? it?.track, src);
        loaded += items.length;
        report();
      });
    } catch (err) {
      // A single broken/unavailable playlist should not break the whole library.
      console.warn(`Skipping playlist ${pl.name}`, err);
    }
  });

  return { sources, tracks: [...byId.values()] };
}
