import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./auth', () => ({ getAccessToken: async () => 'token' }));

import { fetchLibrary } from './library';

const track = (n: number) => ({
  id: `t${n}`,
  name: `Song ${n}`,
  type: 'track',
  duration_ms: 1000,
  artists: [{ id: 'a', name: 'Artist' }],
  external_ids: { isrc: `ISRC${n}` },
  album: { name: 'Album', images: [] },
});

/** Fake Spotify: `likedTotal` liked songs, pages listed in `failOffsets` answer 404. */
function fakeSpotify(likedTotal: number, failOffsets: number[]) {
  return vi.fn(async (url: string) => {
    const u = new URL(url);
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (u.pathname === '/v1/me/tracks') {
      const limit = Number(u.searchParams.get('limit'));
      const offset = Number(u.searchParams.get('offset') ?? 0);
      if (limit === 1) return json({ items: [], total: likedTotal });
      if (failOffsets.includes(offset)) return json({ error: { status: 404, message: 'boom' } }, 404);
      const items = Array.from({ length: Math.max(0, Math.min(limit, likedTotal - offset)) }, (_, i) => ({ track: track(offset + i) }));
      return json({ items, total: likedTotal, next: null });
    }
    return json({ items: [], total: 0, next: null });
  });
}

const me = { id: 'me', name: 'Me' };

describe('fetchLibrary', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('loads all liked songs', async () => {
    vi.stubGlobal('fetch', fakeSpotify(230, []));
    const lib = await fetchLibrary(me, () => {});
    expect(lib.tracks).toHaveLength(230);
    expect(lib.skipped).toBe(0);
  });

  it('skips a few failing pages instead of failing everything', async () => {
    vi.stubGlobal('fetch', fakeSpotify(500, [150]));
    const warnings: string[] = [];
    const lib = await fetchLibrary(me, () => {}, (level, msg) => level === 'warn' && warnings.push(msg));
    expect(lib.tracks).toHaveLength(450);
    expect(lib.skipped).toBe(50);
    expect(warnings.some((w) => w.includes('page failed'))).toBe(true);
  });

  it('fails when too many pages fail', async () => {
    vi.stubGlobal('fetch', fakeSpotify(200, [50, 100]));
    await expect(fetchLibrary(me, () => {})).rejects.toThrow('boom');
  });

  it('drops unplayable tracks, keeps only own additions in collab playlists, records top ranks', async () => {
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    const page = (items: unknown[]) => json({ items, total: items.length, next: null });
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(url);
        const u = new URL(url);
        if (u.pathname === '/v1/me/tracks') {
          if (u.searchParams.get('limit') === '1') return json({ items: [], total: 2 });
          return page([{ track: track(1) }, { track: { ...track(2), is_playable: false } }]);
        }
        if (u.pathname === '/v1/me/playlists') {
          return page([
            { id: 'own', name: 'Mine', collaborative: false, owner: { id: 'me' }, items: { total: 1 } },
            { id: 'col', name: 'Shared', collaborative: true, owner: { id: 'friend' }, items: { total: 2 } },
            { id: 'fol', name: 'Followed', collaborative: false, owner: { id: 'friend' }, items: { total: 1 } },
          ]);
        }
        if (u.pathname === '/v1/playlists/own/items') return page([{ item: track(3), added_by: { id: 'me' } }]);
        if (u.pathname === '/v1/playlists/col/items') {
          return page([
            { item: track(4), added_by: { id: 'me' } },
            { item: track(5), added_by: { id: 'friend' } },
          ]);
        }
        if (u.pathname === '/v1/me/top/tracks') {
          const range = u.searchParams.get('time_range');
          return page(range === 'short_term' ? [track(6), track(1)] : range === 'long_term' ? [track(1)] : []);
        }
        return page([]);
      }),
    );
    const lib = await fetchLibrary(me, () => {});
    const ids = lib.tracks.map((t) => t.i).sort();
    expect(ids).toEqual(['t1', 't3', 't4', 't6']);
    const t1 = lib.tracks.find((t) => t.i === 't1')!;
    expect(t1.tr).toEqual({ s: 2, l: 1 });
    expect(t1.src.map((s) => lib.kinds[s]).sort()).toEqual(['liked', 'top_long', 'top_short']);
    const t4 = lib.tracks.find((t) => t.i === 't4')!;
    expect(lib.kinds[t4.src[0]]).toBe('collab');
    expect(lib.hasTop).toBe(true);
    expect(urls.filter((x) => !x.includes('/me/playlists')).every((x) => x.includes('market=from_token'))).toBe(true);
  });

  it('credits only the adder across the owner and collaborators, even with missing metadata', async () => {
    const page = (items: unknown[]) => Response.json({ items, total: items.length, next: null });
    const owner = { id: 'owner' };
    vi.stubGlobal('fetch', async (url: string) => {
      switch (new URL(url).pathname) {
        case '/v1/me/playlists':
          return page([
            { id: 'shared', name: 'Shared', owner, collaborative: true },
            { id: 'personal', name: 'Personal', owner, collaborative: false },
          ]);
        case '/v1/playlists/shared/items':
          return page([
            { item: track(1), added_by: { id: 'friend' } },
            { track: track(2), added_by: owner },
            { item: track(3), added_by: null },
            { item: track(4) },
            { item: track(5), added_by: {} },
          ]);
        case '/v1/playlists/personal/items':
          return page([{ item: track(6), added_by: { id: 'friend' } }, { item: track(7) }]);
        default:
          return page([]);
      }
    });
    const songsFor = async (id: string) => {
      const lib = await fetchLibrary({ id, name: id }, () => {});
      return lib.tracks.map((t) => t.i);
    };
    expect(await songsFor('owner')).toEqual(['t2']);
    expect(await songsFor('friend')).toEqual(['t1']);
    expect(await songsFor('third')).toEqual([]);
  });

  it('still loads when top tracks are not permitted', async () => {
    const base = fakeSpotify(3, []);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('/me/top/')
          ? new Response(JSON.stringify({ error: { status: 403, message: 'Insufficient client scope' } }), { status: 403 })
          : base(url),
      ),
    );
    const lib = await fetchLibrary(me, () => {});
    expect(lib.tracks).toHaveLength(3);
    expect(lib.hasTop).toBe(false);
  });
});
