import {describe, expect, it} from 'vitest';

import {outcome} from '../../../shared/results.ts';
import {clashes} from '../../../shared/schedule.ts';
import {newLive, scoreboard, SPORTS} from '../../../shared/scoring.ts';
import {champion} from '../../../shared/standings.ts';
import {
  eliminationExample,
  fullExample,
  NEAR_THE_END,
  roundRobinExample,
  scoringExample,
  upperLowerExample,
} from './examples.ts';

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

  it('start the scoreboard near the end of a match', () => {
    expect(scoringExample(names, 3).stages[0].matches).toHaveLength(1);
    const boards = SPORTS.map(sport => {
      const live = {...newLive(sport), log: NEAR_THE_END[sport]};
      const {done, points, set, period} = scoreboard(live, sport === 'basketball' ? 1 : 3);
      expect(done, sport).toBe(false);
      return [sport, points.left, points.right, set?.left ?? period];
    });
    expect(boards).toEqual([
      ['badminton', '14', '13', 1],
      ['table_tennis', '10', '9', 1],
      ['tennis', '40', '40', 5],
      ['basketball', '62', '60', 4],
      ['other', '20', '19', 1],
    ]);
  });
});
