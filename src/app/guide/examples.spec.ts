import {describe, expect, it} from 'vitest';

import {outcome} from '../../../shared/results.ts';
import {clashes} from '../../../shared/schedule.ts';
import {champion} from '../../../shared/standings.ts';
import {eliminationExample, fullExample, roundRobinExample, upperLowerExample} from './examples.ts';

const names = {
  league: 'League',
  cup: 'Cup',
  second: 'Second',
  openers: 'Openers',
  groups: 'Groups',
  finals: 'Finals',
  court: (n: number) => `Court ${n}`,
};

// The guide states these numbers in its text.
describe('guide examples', () => {
  it('match what the guide says about each format', () => {
    const count = (t: ReturnType<typeof roundRobinExample>) => t.stages[0].matches.length;
    expect(count(roundRobinExample(names))).toBe(6);
    expect(count(eliminationExample(names))).toBe(5);
    expect(count(upperLowerExample(names))).toBe(7);
    // Okafor and Reyes start a round later.
    const first = eliminationExample(names).stages[0].matches.filter(m => m.round === 1);
    expect(first.flatMap(m => [m.left, m.right]).sort()).toEqual(['p3', 'p4', 'p5', 'p6']);
    for (const t of [
      roundRobinExample(names),
      eliminationExample(names),
      upperLowerExample(names),
    ]) {
      expect(champion(t.stages)).not.toBeNull();
    }
  });

  it('run the full example from the first draw to a champion', () => {
    const steps = fullExample(names);
    const [drawn] = steps;
    expect(
      drawn.stages.map(s => s.groups.map(g => g.places.length || g.participantIds.length)),
    ).toEqual([Array(8).fill(2), [4, 4], [4]]);
    expect(drawn.stages.map(s => s.matches.length)).toEqual([8, 12, 7]);
    // Everything has a time from the start, and nothing clashes.
    expect(drawn.stages.flatMap(s => s.matches).filter(m => !m.startAt)).toEqual([]);
    expect(clashes(drawn.stages.flatMap(s => s.matches)).size).toBe(0);
    expect(drawn.stages[1].matches.every(m => outcome(m, 'round_robin').state === 'waiting')).toBe(
      true,
    );
    expect(
      steps.map(t => t.stages.map(s => s.groups.flatMap(g => g.participantIds).length)),
    ).toEqual([
      [16, 0, 0],
      [16, 8, 0],
      [16, 8, 4],
      [16, 8, 4],
    ]);
    expect(steps.map(t => champion(t.stages) !== null)).toEqual([false, false, false, true]);
  });
});
