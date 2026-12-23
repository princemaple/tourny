import {advance, isComplete, outcome} from './results.ts';
import type {Group, Match, Place, Stage, StageType} from './types.ts';

export type Standing = {
  participantId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gamesFor: number;
  gamesAgainst: number;
  pointsFor: number;
  pointsAgainst: number;
};

const blank = (participantId: string): Standing => ({
  participantId,
  played: 0,
  won: 0,
  drawn: 0,
  lost: 0,
  gamesFor: 0,
  gamesAgainst: 0,
  pointsFor: 0,
  pointsAgainst: 0,
});

function tally(ids: string[], matches: Match[]): Map<string, Standing> {
  const rows = new Map(ids.map(id => [id, blank(id)]));

  for (const m of matches) {
    const {state, winner, score} = outcome(m, 'round_robin');
    const left = rows.get(m.left ?? '');
    const right = rows.get(m.right ?? '');
    if (state !== 'done' || !left || !right) continue;

    for (const [row, side, opposite] of [
      [left, 'left', 'right'],
      [right, 'right', 'left'],
    ] as const) {
      row.played++;
      row.won += +(winner === side);
      row.lost += +(winner === opposite);
      row.drawn += +!winner;
      row.gamesFor += score[side];
      row.gamesAgainst += score[opposite];
      for (const g of m.games) {
        row.pointsFor += g[side];
        row.pointsAgainst += g[opposite];
      }
    }
  }
  return rows;
}

/** Two for a win, one for a draw. Only used for ordering. */
const rating = (s: Standing) => s.won * 2 + s.drawn;

/**
 * Ranks a round-robin group: results, then results among the tied, then game difference, then
 * point difference, then seed.
 */
export function standings(ids: string[], matches: Match[]): Standing[] {
  const rows = [...tally(ids, matches).values()];
  const mini = new Map<string, number>();

  for (const row of rows) {
    const tied = rows.filter(r => rating(r) === rating(row)).map(r => r.participantId);
    if (tied.length > 1) {
      mini.set(row.participantId, rating(tally(tied, matches).get(row.participantId)!));
    }
  }

  return rows.sort(
    (a, b) =>
      rating(b) - rating(a) ||
      (mini.get(b.participantId) ?? 0) - (mini.get(a.participantId) ?? 0) ||
      b.gamesFor - b.gamesAgainst - (a.gamesFor - a.gamesAgainst) ||
      b.pointsFor - b.pointsAgainst - (a.pointsFor - a.pointsAgainst) ||
      ids.indexOf(a.participantId) - ids.indexOf(b.participantId),
  );
}

/** Final placing in a finished bracket: the later you are knocked out, the higher you finish. */
function bracketPlacing(ids: string[], matches: Match[], type: StageType): string[] {
  const depth = {main: 0, upper: 0, lower: 0, final: 1000};
  const knockedOutAt = new Map<string, number>();

  for (const m of matches) {
    const {winner} = outcome(m, type);
    if (!winner || m.bracket === 'upper') continue;
    const loser = winner === 'left' ? m.right! : m.left!;
    const victor = m[winner]!;
    const at = depth[m.bracket] + m.round;
    knockedOutAt.set(loser, Math.max(at, knockedOutAt.get(loser) ?? 0));
    // Whoever wins the last match played finishes just above its loser.
    if (at + 0.5 > (knockedOutAt.get(victor) ?? 0)) knockedOutAt.set(victor, at + 0.5);
  }
  return [...ids].sort((a, b) => (knockedOutAt.get(b) ?? 0) - (knockedOutAt.get(a) ?? 0));
}

export function placing(group: Group, matches: Match[], type: StageType): string[] {
  const own = matches.filter(m => m.groupId === group.id);
  return type === 'round_robin'
    ? standings(group.participantIds, own).map(s => s.participantId)
    : bracketPlacing(group.participantIds, own, type);
}

export const groupSize = (g: Group) => g.places.length || g.participantIds.length;

/**
 * The places that go through, best first: all group winners, then all runners-up, and so on.
 * Known as soon as the groups are, long before anyone has played.
 */
export function placesThrough(stage: Stage): Place[] {
  // An empty group is expected to fill up.
  const count = (g: Group) => Math.min(g.winnerCount, groupSize(g) || Infinity);
  const ranks = Math.max(0, ...stage.groups.map(count));
  return Array.from({length: ranks}, (_, i) =>
    stage.groups.filter(g => i < count(g)).map(g => ({groupId: g.id, rank: i + 1})),
  ).flat();
}

export const samePlace = (a: Place, b: Place) => a.groupId === b.groupId && a.rank === b.rank;

export type Settled = {
  stages: Stage[];
  /** Who finished where, best first, for every group that is finished. */
  finished: Map<string, string[]>;
};

/** Carries results through the tournament: along each bracket, and from stage to stage. */
export function settle(stages: Stage[]): Settled {
  const finished = new Map<string, string[]>();
  const whoTook = (p: Place) => finished.get(p.groupId)?.[p.rank - 1] ?? null;

  const settled = stages.map(s => {
    const groups = s.groups.map(g =>
      g.places.length ? {...g, participantIds: g.places.map(whoTook).filter(id => id !== null)} : g,
    );
    const {matches} = advance(s.matches, s.type, whoTook);
    for (const g of groups) {
      const own = matches.filter(m => m.groupId === g.id);
      if (own.length && isComplete(own, s.type)) finished.set(g.id, placing(g, own, s.type));
    }
    return {...s, groups, matches};
  });
  return {stages: settled, finished};
}

/** The tournament winner, once the last stage has a single group that is finished. */
export function champion(stages: Stage[]): string | null {
  const last = stages.at(-1);
  if (!last || last.groups.length !== 1 || !last.matches.length) return null;
  if (!isComplete(last.matches, last.type)) return null;
  return placing(last.groups[0], last.matches, last.type)[0] ?? null;
}

/** Deals seeds into groups back and forth (A B C, C B A), so that groups are evenly matched. */
export function dealIntoGroups<T>(seeds: T[], groupCount: number): T[][] {
  const groups: T[][] = Array.from({length: groupCount}, () => []);
  seeds.forEach((seed, i) => {
    const lap = Math.floor(i / groupCount);
    const n = i % groupCount;
    groups[lap % 2 ? groupCount - 1 - n : n].push(seed);
  });
  return groups;
}
