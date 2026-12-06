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
});
