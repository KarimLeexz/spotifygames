import { describe, expect, it } from 'vitest';
import { songKey } from './matching';

const same = (a: Parameters<typeof songKey>, b: Parameters<typeof songKey>) =>
  expect(songKey(...a)).toBe(songKey(...b));
const diff = (a: Parameters<typeof songKey>, b: Parameters<typeof songKey>) =>
  expect(songKey(...a)).not.toBe(songKey(...b));

describe('songKey', () => {
  it('treats single and album release as the same', () => {
    same(['Blinding Lights', ['The Weeknd'], 'Blinding Lights'], ['Blinding Lights', ['The Weeknd'], 'After Hours']);
  });

  it('ignores remaster / radio edit / explicit / version suffixes', () => {
    const base: Parameters<typeof songKey> = ['Bohemian Rhapsody', ['Queen'], 'A Night at the Opera'];
    same(base, ['Bohemian Rhapsody - Remastered 2011', ['Queen'], 'A Night at the Opera']);
    same(base, ['Bohemian Rhapsody - 2011 Remaster', ['Queen'], 'Greatest Hits']);
    same(base, ['Bohemian Rhapsody (Remastered)', ['Queen'], 'x']);
    same(base, ['Bohemian Rhapsody - Radio Edit', ['Queen'], 'x']);
    same(base, ['Bohemian Rhapsody (Explicit)', ['Queen'], 'x']);
    same(base, ['Bohemian Rhapsody - Single Version', ['Queen'], 'x']);
    same(base, ['Bohemian Rhapsody [Album Version]', ['Queen'], 'x']);
    same(base, ['Bohemian Rhapsody - Mono', ['Queen'], 'x']);
  });

  it('treats remixes, live, acoustic, sped up as different', () => {
    const base: Parameters<typeof songKey> = ['Levitating', ['Dua Lipa'], 'Future Nostalgia'];
    diff(base, ['Levitating - Remix', ['Dua Lipa'], 'x']);
    diff(base, ['Levitating (The Blessed Madonna Remix)', ['Dua Lipa'], 'x']);
    diff(base, ['Levitating - Live', ['Dua Lipa'], 'x']);
    diff(base, ['Levitating', ['Dua Lipa'], 'Live at Wembley']);
    diff(base, ['Levitating - Acoustic', ['Dua Lipa'], 'x']);
    diff(base, ['Levitating (Sped Up)', ['Dua Lipa'], 'x']);
    diff(base, ['Levitating - Instrumental', ['Dua Lipa'], 'x']);
    diff(base, ["Levitating (Taylor's Version)", ['Dua Lipa'], 'x']);
  });

  it('treats different featured artists as different songs', () => {
    diff(["Boy's a liar", ['PinkPantheress'], 'x'], ["Boy's a liar", ['PinkPantheress', 'Ice Spice'], 'x']);
    diff(["Boy's a liar", ['PinkPantheress'], 'x'], ["Boy's a liar (feat. Ice Spice)", ['PinkPantheress'], 'x']);
    // feat. in title and in artist list is the same song
    same(['Sweet Song (feat. Ice Spice)', ['PinkPantheress', 'Ice Spice'], 'a'], ['Sweet Song', ['PinkPantheress', 'Ice Spice'], 'b']);
    same(['Sweet Song (with Ice Spice)', ['PinkPantheress'], 'a'], ['Sweet Song feat. Ice Spice', ['PinkPantheress'], 'b']);
  });

  it('normalizes case, accents, punctuation and artist order', () => {
    same(['Café Del Mar', ['A', 'B'], 'x'], ['cafe del mar', ['B', 'A'], 'y']);
    same(['Rock & Roll', ['A'], 'x'], ['Rock and Roll', ['A'], 'y']);
    diff(['Song', ['A'], 'x'], ['Song', ['B'], 'x']);
    diff(['Song Pt. 2', ['A'], 'x'], ['Song', ['A'], 'x']);
  });

  it('does not treat "alive" album names as live albums', () => {
    same(['Song', ['A'], 'Alive'], ['Song', ['A'], 'Single']);
  });
});
