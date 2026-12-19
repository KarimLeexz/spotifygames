import type { TrackIn } from '../../shared/protocol';

const BLOCKED_ARTIST_ID = '3meJIgRw7YleJrmbpbJK6S'; // Die drei ???

export interface SongGroup {
  /** All Spotify track ids that belong to this song (across players). */
  trackIds: string[];
  /** playerId -> source names (e.g. "Liked Songs", "Playlist · Chill") */
  owners: Map<string, Set<string>>;
  /** playerId -> that player's version of the track */
  tracks: Map<string, TrackIn>;
}

export interface SongIndex {
  groups: SongGroup[];
  /** playerId -> indices into `groups` */
  playerGroups: Map<string, number[]>;
}

export interface LibraryLike {
  sources: string[];
  tracks: TrackIn[];
}

/**
 * Groups all tracks of all players into songs. Tracks are linked when they share an
 * ISRC or the same matching key (computed client side with shared/matching.ts).
 */
export function buildIndex(libs: Map<string, LibraryLike>): SongIndex {
  const parent: number[] = [];
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  const nodeOf = new Map<string, number>();
  const byIsrc = new Map<string, number>();
  const byKey = new Map<string, number>();

  for (const lib of libs.values()) {
    for (const t of lib.tracks) {
      if (nodeOf.has(t.i)) continue;
      if (t.a.some((artist) => artist?.[0] === BLOCKED_ARTIST_ID)) continue;
      const node = parent.length;
      parent.push(node);
      nodeOf.set(t.i, node);
      if (t.s) {
        const other = byIsrc.get(t.s);
        if (other === undefined) byIsrc.set(t.s, node);
        else union(node, other);
      }
      const other = byKey.get(t.k);
      if (other === undefined) byKey.set(t.k, node);
      else union(node, other);
    }
  }

  const groupOfRoot = new Map<number, number>();
  const groups: SongGroup[] = [];
  const playerGroups = new Map<string, number[]>();

  for (const [pid, lib] of libs) {
    const mine = new Set<number>();
    for (const t of lib.tracks) {
      const node = nodeOf.get(t.i);
      if (node === undefined) continue; // Excluded from the song pool.
      const root = find(node);
      let gi = groupOfRoot.get(root);
      if (gi === undefined) {
        gi = groups.length;
        groupOfRoot.set(root, gi);
        groups.push({ trackIds: [], owners: new Map(), tracks: new Map() });
      }
      const g = groups[gi];
      if (!g.trackIds.includes(t.i)) g.trackIds.push(t.i);
      let src = g.owners.get(pid);
      if (!src) g.owners.set(pid, (src = new Set()));
      for (const s of t.src) {
        const name = lib.sources[s];
        if (name) src.add(name);
      }
      if (!g.tracks.has(pid)) g.tracks.set(pid, t);
      mine.add(gi);
    }
    playerGroups.set(pid, [...mine]);
  }

  return { groups, playerGroups };
}
