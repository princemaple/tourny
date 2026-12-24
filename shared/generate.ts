import type {Bracket, Feed, Group, Match, Place, StageType} from './types.ts';

type Entrant = {id: string} | {feed: Feed};
/** `null` is a bye: nobody will ever fill this slot. */
type Slot = Entrant | null;
/** A participant id, or the place in an earlier stage that decides who it will be. */
type Seed = string | Place;

const entrant = (seed: Seed): Entrant => (typeof seed === 'string' ? {id: seed} : {feed: seed});
const slots = (l: Entrant, r: Entrant) => ({
  left: 'id' in l ? l.id : null,
  right: 'id' in r ? r.id : null,
  leftFeed: 'feed' in l ? l.feed : null,
  rightFeed: 'feed' in r ? r.feed : null,
});

const newMatch = (groupId: string, bestOf: number): Match => ({
  id: crypto.randomUUID(),
  groupId,
  bracket: 'main',
  round: 1,
  position: 0,
  seq: 0,
  left: null,
  right: null,
  leftFeed: null,
  rightFeed: null,
  ifNeeded: false,
  bestOf,
  games: [],
  forfeit: null,
  live: null,

  startAt: null,
  endAt: null,
  venueId: null,
});

/** Circle method: everyone meets once, and nobody plays twice in a round. */
export function roundRobin(groupId: string, seeds: Seed[], bestOf: number): Match[] {
  const matches: Match[] = [];
  const ring: (Seed | null)[] = seeds.length % 2 ? [...seeds, null] : [...seeds];

  for (let round = 1; round < ring.length; round++) {
    let position = 0;
    for (let i = 0; i < ring.length / 2; i++) {
      const a = ring[i];
      const b = ring[ring.length - 1 - i];
      if (!a || !b) continue;
      // The pivot would always be listed first otherwise.
      const [left, right] = i === 0 && round % 2 === 0 ? [b, a] : [a, b];
      matches.push({
        ...newMatch(groupId, bestOf),
        round,
        position: position++,
        seq: matches.length + 1,
        ...slots(entrant(left), entrant(right)),
      });
    }
    ring.splice(1, 0, ring.pop()!);
  }
  return matches;
}

/** Seed numbers in bracket order, so that 1 and 2 can only meet in the final: 1 8 4 5 2 7 3 6. */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const sum = order.length * 2 + 1;
    order = order.flatMap(seed => [seed, sum - seed]);
  }
  return order;
}

export function elimination(groupId: string, seeds: Seed[], bestOf: number): Match[] {
  const b = new BracketBuilder(groupId, bestOf);
  b.upper('main', seeds);
  return b.finish();
}

export function doubleElimination(groupId: string, seeds: Seed[], bestOf: number): Match[] {
  const b = new BracketBuilder(groupId, bestOf);
  const {champion, losers} = b.upper('upper', seeds);
  if (!champion) return [];

  // The losers of upper round 1 play each other. After that, each lower "drop" round takes in the
  // losers of the next upper round, followed by a round among the survivors.
  let round = 1;
  let survivors: Slot[] = losers[0];
  if (survivors.length > 1) {
    survivors = b.round('lower', round++, 5, pairUp(survivors)).winners;
  }
  for (let r = 1; r < losers.length; r++) {
    // Flipping alternate rounds keeps recent opponents apart.
    const drops = r % 2 ? [...losers[r]].reverse() : losers[r];
    const pairs = survivors.map((s, i): [Slot, Slot] => [drops[i], s]);
    survivors = b.round('lower', round++, (r + 1) * 3 + 1, pairs).winners;
    if (survivors.length > 1) {
      survivors = b.round('lower', round++, (r + 1) * 3 + 2, pairUp(survivors)).winners;
    }
  }

  const final = b.match('final', 1, 0, Infinity, champion, survivors[0]!);
  const decider = b.match(
    'final',
    2,
    0,
    Infinity,
    {feed: {matchId: final.id, take: 'winner'}},
    {feed: {matchId: final.id, take: 'loser'}},
  );
  decider.ifNeeded = true;
  // Keep each finalist on the same side in both matches. The decider only happens when the right
  // side won the first final, so left is always that match's loser.
  decider.leftFeed = {matchId: final.id, take: 'loser'};
  decider.rightFeed = {matchId: final.id, take: 'winner'};
  return b.finish();
}

const pairUp = (slots: Slot[]): [Slot, Slot][] =>
  slots.flatMap((s, i) => (i % 2 ? [] : [[s, slots[i + 1]] as [Slot, Slot]]));

class BracketBuilder {
  #matches: {match: Match; order: number}[] = [];

  constructor(
    private groupId: string,
    private bestOf: number,
  ) {}

  match(bracket: Bracket, round: number, position: number, order: number, l: Entrant, r: Entrant) {
    const match: Match = {
      ...newMatch(this.groupId, this.bestOf),
      bracket,
      round,
      position,
      ...slots(l, r),
    };
    this.#matches.push({match, order});
    return match;
  }

  /** Plays one round. Byes never become matches; the opponent simply moves on. */
  round(bracket: Bracket, round: number, order: number, pairs: [Slot, Slot][]) {
    const winners: Slot[] = [];
    const losers: Slot[] = [];
    pairs.forEach(([l, r], position) => {
      if (l && r) {
        const {id} = this.match(bracket, round, position, order, l, r);
        winners.push({feed: {matchId: id, take: 'winner'}});
        losers.push({feed: {matchId: id, take: 'loser'}});
      } else {
        winners.push(l ?? r);
        losers.push(null);
      }
    });
    return {winners, losers};
  }

  upper(bracket: Bracket, seeds: Seed[]) {
    const losers: Slot[][] = [];
    if (seeds.length < 2) return {champion: null, losers};

    let size = 2;
    while (size < seeds.length) size *= 2;
    let line: Slot[] = seedOrder(size).map(n => (n <= seeds.length ? entrant(seeds[n - 1]) : null));

    for (let round = 1; line.length > 1; round++) {
      const played = this.round(bracket, round, round * 3, pairUp(line));
      line = played.winners;
      losers.push(played.losers);
    }
    return {champion: line[0], losers};
  }

  /** Numbers the matches in playing order: upper round, then the lower rounds it feeds. */
  finish(): Match[] {
    return this.#matches
      .sort((a, b) => (a.order === b.order ? 0 : a.order - b.order))
      .map(({match}, i) => ({...match, seq: i + 1}));
  }
}

const generators: Record<StageType, typeof roundRobin> = {
  round_robin: roundRobin,
  elimination,
  upper_lower: doubleElimination,
};

export function generateMatches(
  type: StageType,
  groups: Pick<Group, 'id' | 'participantIds' | 'places'>[],
  bestOf: number,
): Match[] {
  return groups.flatMap(g =>
    generators[type](g.id, g.places.length ? g.places : g.participantIds, bestOf),
  );
}
