/**
 * Song identity used to decide whether two Spotify tracks are "the same song".
 *
 * Rules (agreed with the players):
 *  - Same song:  single vs. album release, remasters, radio edits, explicit/clean,
 *                "album/single version", mono/stereo, "from <movie>" suffixes.
 *  - Different:  remixes, live, acoustic, sped up/slowed, instrumental, re-recordings,
 *                and any version with a different set of (featured) artists.
 *
 * Two tracks are merged when they share an ISRC OR produce the same key.
 *
 * Changing the key? Bump VERSION in src/spotify/libraryCache.ts, cached libraries carry old keys.
 */

/** Suffixes that do NOT make a track a different song. Matched against a whole cleaned segment. */
const SAME_SONG_SEGMENTS: RegExp[] = [
  /^(\d{4} )?(digital(ly)? )?(re ?master(ed)?|remastered version)( version)?( \d{4})?( version)?$/,
  /^re ?master(ed)? (in )?\d{4}( version)?$/,
  /^\d{4} (digital )?re ?master(ed)?( version)?$/,
  /^(\d{4} )?(radio|single|album|lp|original|explicit|clean|censored|uncensored|dirty|main|full length)( edit| version| mix| cut)?$/,
  /^(edit|explicit|clean|single|bonus track|bonus|mono|stereo|mono version|stereo version|stereo mix|mono mix)$/,
  /^(from|taken from|as featured in|original motion picture soundtrack|from the motion picture)\b.*$/,
  /^(original )?soundtrack( version)?$/,
];

/** Segments that introduce featured artists, e.g. "feat. Ice Spice", "with Drake". */
const FEAT_SEGMENT = /^(feat\.?|ft\.?|featuring|with)\s+(.+)$/;
const INLINE_FEAT = /\s(?:feat\.?|ft\.?|featuring)\s+(.+)$/;

const LIVE_ALBUM = /\b(live|unplugged|in concert)\b/;

export function fold(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’`´]/g, "'");
}

/** lower-case, no accents, punctuation -> space, "&" -> "and". */
export function clean(s: string): string {
  return fold(s)
    .replace(/&/g, ' and ')
    .replace(/'/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function splitArtistNames(s: string): string[] {
  return s
    .split(/\s*(?:,|&|\band\b|\+)\s*/i)
    .map(clean)
    .filter(Boolean);
}

export interface ParsedTitle {
  base: string;
  markers: string[];
  featured: string[];
}

export function parseTitle(name: string): ParsedTitle {
  let s = fold(name);
  const segments: string[] = [];

  // (...) and [...] segments
  s = s.replace(/[([]([^()[\]]*)[)\]]/g, (_m, inner: string) => {
    segments.push(inner);
    return ' ';
  });

  // " - Remastered 2011" style suffixes (spaced hyphen / en dash / em dash)
  const dashParts = s.split(/\s+[-–—]\s+/);
  s = dashParts.shift() ?? '';
  segments.push(...dashParts);

  const featured: string[] = [];
  const inline = s.match(INLINE_FEAT);
  if (inline) {
    featured.push(...splitArtistNames(inline[1]));
    s = s.slice(0, inline.index);
  }

  const markers: string[] = [];
  for (const raw of segments) {
    const seg = raw.trim();
    if (!seg) continue;
    const feat = seg.match(FEAT_SEGMENT);
    if (feat) {
      featured.push(...splitArtistNames(feat[2]));
      continue;
    }
    const c = clean(seg);
    if (!c) continue;
    if (SAME_SONG_SEGMENTS.some((re) => re.test(c))) continue;
    markers.push(c);
  }

  return { base: clean(s), markers, featured };
}

/**
 * Matching key for a track. `artists` are the artist names of the track (Spotify artists array).
 */
export function songKey(name: string, artists: string[], albumName = ''): string {
  const { base, markers, featured } = parseTitle(name);
  const artistSet = new Set<string>();
  for (const a of artists) {
    const c = clean(a);
    if (c) artistSet.add(c);
  }
  for (const f of featured) artistSet.add(f);

  const m = new Set(markers);
  // Tracks on live albums are usually titled without "(Live)".
  if (LIVE_ALBUM.test(clean(albumName)) && ![...m].some((x) => /\blive\b/.test(x))) m.add('live');

  const markerPart = m.size ? `#${[...m].sort().join('|')}` : '';
  return `${base || clean(name)}${markerPart}@${[...artistSet].sort().join(',')}`;
}
