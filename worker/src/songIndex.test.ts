import { expect, it } from 'vitest';
import type { TrackIn } from '../../shared/protocol';
import { buildIndex } from './songIndex';

it('excludes Die drei ??? from the pool even as a guest artist, without matching titles', () => {
  const series: [string, string] = ['3meJIgRw7YleJrmbpbJK6S', 'Die drei ???'];
  const song: TrackIn = {
    i: 'song', n: 'Die drei ???', a: [['other', 'Other']], d: 120000, al: '', k: 'song', src: [0],
  };
  const episode = { ...song, i: 'episode', a: [series] };
  const feature = { ...song, i: 'feature', a: [...song.a, series] };
  const index = buildIndex(new Map([
    ['one', { sources: ['Liked Songs'], tracks: [episode, song] }],
    ['two', { sources: ['Playlist · Mix'], tracks: [feature, episode] }],
  ]));
  expect(index.groups.map((group) => group.trackIds)).toEqual([['song']]);
  expect([...index.groups[0].owners.keys()]).toEqual(['one']);
  expect(index.playerGroups.get('two')).toEqual([]);
});
