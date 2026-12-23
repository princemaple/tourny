import {describe, expect, it} from 'vitest';

import {
  doubleElimination,
  elimination,
  generateMatches,
  roundRobin,
  seedOrder,
} from './generate.ts';
import {advance, isComplete, outcome, scoreError} from './results.ts';
import {allSlots, clashes, schedule} from './schedule.ts';
import {champion, dealIntoGroups, placesThrough, placing, settle, standings} from './standings.ts';
import type {Match, MatchFeed, SlotRule, Stage, StageType} from './types.ts';

const players = (n: number) => Array.from({length: n}, (_, i) => `p${i + 1}`);
const sizes = Array.from({length: 31}, (_, i) => i + 2);

/** Plays every match, letting `pick` choose the winner, and advances after each result. */
function playOut(matches: Match[], type: StageType, pick: (m: Match) => 'left' | 'right') {
  let played = 0;
  for (;;) {
    const next = matches.find(m => outcome(m, type).state === 'ready');
    if (!next) return {matches, played};
    const games = Array.from({length: Math.floor(next.bestOf / 2) + 1}, () =>
      pick(next) === 'left' ? {left: 1, right: 0} : {left: 0, right: 1},
    );
    const result = advance(
      matches.map(m => (m.id === next.id ? {...m, games} : m)),
      type,
    );
    expect(result.dropped).toEqual([]);
    matches = result.matches;
    played++;
  }
}
const seedOf = (id: string | null) => Number(id!.slice(1));
const favourite = (m: Match) => (seedOf(m.left) < seedOf(m.right) ? 'left' : 'right');
const underdog = (m: Match) => (favourite(m) === 'left' ? 'right' : 'left');

describe('round robin', () => {
  it.each(sizes)('pairs %i participants exactly once, at most once per round', n => {
    const matches = roundRobin('g', players(n), 1);
    expect(matches).toHaveLength((n * (n - 1)) / 2);
    const pairs = matches.map(m => [m.left, m.right].sort().join());
    expect(new Set(pairs).size).toBe(pairs.length);
    for (let r = 1; r <= matches.at(-1)!.round; r++) {
      const busy = matches.filter(m => m.round === r).flatMap(m => [m.left, m.right]);
      expect(new Set(busy).size).toBe(busy.length);
    }
  });
});

describe('elimination', () => {
  it('spreads the seeds', () => {
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });

  it.each(sizes)('needs n-1 matches for %i, and the best seeds meet last', n => {
    const matches = elimination('g', players(n), 3);
    expect(matches).toHaveLength(n - 1);
    const done = playOut(matches, 'elimination', favourite);
    expect(done.played).toBe(n - 1);
    expect(isComplete(done.matches, 'elimination')).toBe(true);
    const group = {id: 'g', name: 'A', winnerCount: 1, participantIds: players(n), places: []};
    expect(placing(group, done.matches, 'elimination').slice(0, 2)).toEqual(['p1', 'p2']);
  });
});

describe('double elimination', () => {
  it.each(sizes)('knocks everyone out after two losses, %i participants', n => {
    for (const pick of [favourite, underdog, () => 'left' as const, () => 'right' as const]) {
      const matches = doubleElimination('g', players(n), 1);
      expect(matches).toHaveLength(2 * n - 1);
      matches.forEach(m => {
        for (const feed of [m.leftFeed, m.rightFeed]) {
          if (!feed) continue;
          const {matchId} = feed as MatchFeed;
          expect(matches.find(s => s.id === matchId)!.seq).toBeLessThan(m.seq);
        }
      });

      const done = playOut(matches, 'upper_lower', pick);
      expect(isComplete(done.matches, 'upper_lower')).toBe(true);

      const losses = new Map(players(n).map(p => [p, 0]));
      for (const m of done.matches) {
        const {winner} = outcome(m, 'upper_lower');
        if (!winner) continue;
        const loser = winner === 'left' ? m.right! : m.left!;
        losses.set(loser, losses.get(loser)! + 1);
      }
      const group = {id: 'g', name: 'A', winnerCount: 1, participantIds: players(n), places: []};
      const [first, ...rest] = placing(group, done.matches, 'upper_lower');
      expect(losses.get(first)).toBeLessThan(2);
      rest.forEach(p => expect(losses.get(p)).toBe(2));
    }
  });

  it('plays the deciding final only when the upper-bracket winner loses the first', () => {
    const last = (pick: 'left' | 'right') => {
      const {matches} = playOut(doubleElimination('g', players(4), 1), 'upper_lower', m =>
        m.bracket === 'final' && m.round === 1 ? pick : favourite(m),
      );
      return matches.at(-1)!;
    };
    expect(last('left')).toMatchObject({left: null, right: null});
    expect(last('right')).toMatchObject({left: 'p1', right: 'p2'});
  });
});

describe('results', () => {
  const base = roundRobin('g', players(2), 3)[0];
  const w = {left: 2, right: 1};
  const l = {left: 0, right: 5};
  const d = {left: 1, right: 1};

  it('decides a match', () => {
    const of = (games: Match['games'], bestOf = 3) =>
      outcome({...base, games, bestOf}, 'round_robin');
    expect(of([]).state).toBe('ready');
    expect(of([w]).state).toBe('live');
    expect(of([w, w])).toMatchObject({state: 'done', winner: 'left', score: {left: 2, right: 0}});
    expect(of([w, l, l])).toMatchObject({state: 'done', winner: 'right'});
    expect(of([w, l, d])).toMatchObject({state: 'done', winner: null});
    expect(of([w, l], 2)).toMatchObject({state: 'done', winner: null});
    expect(outcome({...base, forfeit: 'left'}, 'elimination').winner).toBe('right');
  });

  it('refuses impossible scores', () => {
    const err = (games: Match['games'], type: StageType = 'elimination') =>
      scoreError({...base, games}, type);
    expect(err([w, w, l])).toEqual({code: 'gamesAfterWin'});
    expect(err([w, w, w, w])).toEqual({code: 'tooManyGames', params: {max: 3}});
    expect(err([w, l, d])).toEqual({code: 'needsWinner'});
    expect(err([w, l, d], 'round_robin')).toBeNull();
    expect(err([w, l])).toBeNull();
    expect(scoreError({...base, left: null, games: [w]}, 'elimination')).toEqual({code: 'waiting'});
  });

  it('drops later results when an earlier winner changes', () => {
    const {matches} = playOut(elimination('g', players(4), 1), 'elimination', favourite);
    const flip = matches[0];
    const again = advance(
      matches.map(m => (m === flip ? {...m, games: [{left: 0, right: 1}]} : m)),
      'elimination',
    );
    expect(again.dropped).toHaveLength(1);
    expect(again.matches.at(-1)).toMatchObject({left: 'p4', right: 'p2', games: []});
  });
});

describe('standings', () => {
  it('breaks ties head to head before game difference', () => {
    const ids = players(4);
    const result: Record<string, [number, number]> = {
      p1p2: [0, 1],
      p1p3: [9, 0],
      p1p4: [9, 0],
      p2p3: [0, 1],
      p2p4: [1, 0],
      p3p4: [0, 1],
    };
    const matches = roundRobin('g', ids, 1).map(m => {
      const flip = m.left! > m.right!;
      const [a, b] = result[[m.left, m.right].sort().join('')];
      return {...m, games: [flip ? {left: b, right: a} : {left: a, right: b}]};
    });
    const table = standings(ids, matches);
    // p1 and p2 both won two; p2 beat p1 despite p1's far better points.
    expect(table.map(s => s.participantId)).toEqual(['p2', 'p1', 'p4', 'p3']);
    expect(table[1]).toMatchObject({played: 3, won: 2, lost: 1, pointsFor: 18, pointsAgainst: 1});
  });

  it('deals seeds evenly and lists the places that go through by rank', () => {
    const groups = dealIntoGroups(players(8), 2);
    expect(groups).toEqual([
      ['p1', 'p4', 'p5', 'p8'],
      ['p2', 'p3', 'p6', 'p7'],
    ]);
    const stage: Stage = {
      id: 's',
      name: 'Groups',
      type: 'round_robin',
      bestOf: 1,
      winnerCount: 2,
      rules: [],
      groups: groups.map((participantIds, i) => ({
        id: `g${i}`,
        name: 'AB'[i],
        winnerCount: 2,
        participantIds,
        places: [],
      })),
      matches: [],
    };
    stage.matches = playOut(
      stage.groups.flatMap(g => roundRobin(g.id, g.participantIds, 1)),
      'round_robin',
      favourite,
    ).matches;
    const places = placesThrough(stage);
    expect(places.map(p => `${p.groupId}-${p.rank}`)).toEqual(['g0-1', 'g1-1', 'g0-2', 'g1-2']);
    const {finished} = settle([stage]);
    expect(places.map(p => finished.get(p.groupId)![p.rank - 1])).toEqual(['p1', 'p2', 'p4', 'p3']);
    expect(champion([stage])).toBeNull();
  });
});

/** Three stages drawn before anything is played: groups, a bracket, and a round robin of its best. */
function scaffold() {
  const stage = (id: string, type: StageType, groups: Stage['groups']): Stage => {
    const s = {id, name: id, type, bestOf: 1, winnerCount: 2, rules: [], groups};
    return {...s, matches: generateMatches(type, groups, 1)};
  };
  const groups = stage(
    'groups',
    'round_robin',
    dealIntoGroups(players(8), 2).map((participantIds, i) => ({
      id: `g${i}`,
      name: 'AB'[i],
      winnerCount: 2,
      participantIds,
      places: [],
    })),
  );
  const next = (id: string, type: StageType, previous: Stage) =>
    stage(id, type, [
      {id, name: 'A', winnerCount: 2, participantIds: [], places: placesThrough(previous)},
    ]);
  const cup = next('cup', 'upper_lower', groups);
  return [groups, cup, next('last', 'round_robin', cup)];
}

/** Plays a stage, or one group of it, and carries the results through all stages. */
function playStage(stages: Stage[], i: number, groupId?: string) {
  for (;;) {
    const s = stages[i];
    const m = s.matches.find(
      x => (!groupId || x.groupId === groupId) && outcome(x, s.type).state === 'ready',
    );
    if (!m) return stages;
    const games = [favourite(m) === 'left' ? {left: 1, right: 0} : {left: 0, right: 1}];
    const matches = s.matches.map(x => (x === m ? {...m, games} : x));
    stages = settle(stages.with(i, {...s, matches})).stages;
  }
}

describe('stages drawn ahead', () => {
  it('fills in each group as it finishes, through every later stage', () => {
    let stages = scaffold();
    expect(stages.map(s => s.matches.length)).toEqual([12, 7, 1]);
    expect(settle(stages).stages[1].groups[0].participantIds).toEqual([]);

    stages = playStage(stages, 0, 'g0');
    expect(stages[1].groups[0].participantIds).toEqual(['p1', 'p4']);
    // Winners meet the runners-up of the other group.
    const first = () => stages[1].matches.slice(0, 2).map(m => [m.left, m.right]);
    expect(first()).toEqual([
      ['p1', null],
      [null, 'p4'],
    ]);
    stages = playStage(stages, 0);
    expect(first()).toEqual([
      ['p1', 'p3'],
      ['p2', 'p4'],
    ]);
    stages = playStage(stages, 1);
    expect(stages[2].matches[0]).toMatchObject({left: 'p1', right: 'p2'});
    expect(champion(playStage(stages, 2))).toBe('p1');
  });

  it('drops later results only when a correction changes who plays them', () => {
    let stages = playStage(playStage(scaffold(), 0), 1);
    const correct = (ids: string[], winner: string) => {
      const matches = stages[0].matches.map(m =>
        ids.includes(m.left!) && ids.includes(m.right!)
          ? {...m, games: [m.left === winner ? {left: 1, right: 0} : {left: 0, right: 1}]}
          : m,
      );
      return settle(stages.with(0, {...stages[0], matches})).stages;
    };
    // p5 and p8 finish third and fourth either way.
    expect(correct(['p5', 'p8'], 'p8')[1].matches).toEqual(stages[1].matches);
    const swapped = correct(['p1', 'p4'], 'p4');
    expect(swapped[1].matches[0]).toMatchObject({left: 'p4', right: 'p3', games: []});
    expect(swapped[2].matches[0]).toMatchObject({left: null, right: null});
  });

  it.each(['round_robin', 'elimination', 'upper_lower'] as const)(
    'draws the same %s from places as from participants',
    type => {
      for (const n of sizes) {
        const group = {id: 'x', participantIds: players(n), places: []};
        const places = players(n).map((_, i) => ({groupId: 'g', rank: i + 1}));
        const shape = (all: Match[]) => all.map(m => [m.bracket, m.round, m.position, m.seq]);
        const drawn = generateMatches(type, [{...group, participantIds: [], places}], 1);
        const direct = generateMatches(type, [group], 1);
        expect(shape(drawn)).toEqual(shape(direct));
        const known = advance(drawn, type, p => `p${p.rank}`).matches;
        expect(known.map(m => [m.left, m.right])).toEqual(direct.map(m => [m.left, m.right]));
      }
    },
  );
});

describe('schedule', () => {
  const rule: SlotRule = {
    type: 'include',
    venueIds: ['v1', 'v2'],
    startOn: '2026-10-03',
    startAt: '09:00',
    endAt: '12:00',
    duration: 45,
    gap: 15,
    repeatDays: 7,
    endOn: null,
  };

  it('creates slots inside the session, skipping excluded days', () => {
    const rules = [
      {...rule, endOn: '2026-10-17'},
      {type: 'exclude' as const, startOn: '2026-10-09', endOn: '2026-10-11'},
    ];
    const slots = [...allSlots(rules)];
    expect(slots).toHaveLength(12);
    expect(slots[0]).toEqual({
      startAt: '2026-10-03T09:00',
      endAt: '2026-10-03T09:45',
      venueId: 'v1',
    });
    expect(new Set(slots.map(s => s.startAt.slice(0, 10)))).toEqual(
      new Set(['2026-10-03', '2026-10-17']),
    );
  });

  it('fits the last match right up to closing, and runs past midnight', () => {
    expect([
      ...allSlots([{...rule, venueIds: ['v'], gap: 0, duration: 60, repeatDays: null}]),
    ]).toHaveLength(3);
    const late = [
      ...allSlots([
        {
          ...rule,
          venueIds: ['v'],
          startAt: '23:00',
          endAt: '01:00',
          gap: null,
          duration: 60,
          repeatDays: null,
        },
      ]),
    ];
    expect(late.map(s => s.startAt)).toEqual(['2026-10-03T23:00', '2026-10-04T00:00']);
  });

  it('never double-books, and plays feeders first', () => {
    for (const matches of [
      roundRobin('g', players(7), 1),
      doubleElimination('g', players(11), 1),
      elimination('g', players(16), 1),
    ]) {
      const timed = schedule(matches, [rule]);
      expect(timed.every(m => m.startAt)).toBe(true);
      expect(clashes(timed).size).toBe(0);
      const byId = new Map(timed.map(m => [m.id, m]));
      for (const m of timed) {
        for (const f of [m.leftFeed, m.rightFeed]) {
          if (f && 'matchId' in f) expect(byId.get(f.matchId)!.endAt! <= m.startAt!).toBe(true);
        }
      }
    }
  });

  it('works around matches of other stages and leaves out what does not fit', () => {
    const [other] = schedule(roundRobin('x', ['a', 'b'], 1), [rule]);
    const oneDay = {...rule, venueIds: ['v1'], repeatDays: null};
    const timed = schedule(roundRobin('g', players(4), 1), [oneDay], [other]);
    expect(timed.filter(m => m.startAt)).toHaveLength(2);
    expect(clashes([...timed, other]).size).toBe(0);
  });

  it('starts a stage drawn ahead only after the groups that feed it', () => {
    const [groups, cup] = scaffold();
    const played = schedule(groups.matches, [rule]);
    const timed = schedule(cup.matches, [rule], played);
    const end = played
      .map(m => m.endAt!)
      .sort()
      .at(-1)!;
    expect(timed.every(m => m.startAt! >= end)).toBe(true);
    expect(clashes([...played, ...timed]).size).toBe(0);
    const early = {...timed[0], startAt: '2026-10-01T09:00', endAt: '2026-10-01T10:00'};
    expect(clashes([...played, early])).toEqual(new Set([early.id]));
  });
});
