import { describe, expect, it } from 'vitest';
import { scoreEntries } from './protocol';

describe('High score covers', () => {
  it('uses the original lobby seat even when earlier players do not qualify', () => {
    const scores = scoreEntries([
      { name: 'A', score: 0 },
      { name: 'B', score: -1 },
      { name: 'C', score: 7 },
    ], 123);
    expect(scores).toEqual([{ name: 'C', score: 7, at: 123, label: { hue: 6, pattern: 2 } }]);
  });

  it('keeps the original print when the same player changes their cover', () => {
    const player = { name: 'A', score: 12, label: { hue: 9, pattern: 4 } };
    const [first] = scoreEntries([player], 123);
    player.label.hue = 1;
    const [second] = scoreEntries([player], 456);
    expect(first.label).toEqual({ hue: 9, pattern: 4 });
    expect(second.label).toEqual({ hue: 1, pattern: 4 });
  });
});
