import {generateMatches} from '../../../shared/generate';
import {outcome} from '../../../shared/results';
import {schedule} from '../../../shared/schedule';
import {dealIntoGroups, placesThrough, settle} from '../../../shared/standings';
import type {Match, SlotRule, Stage, StageType, Tournament} from '../../../shared/types';

type StagePlan = {
  name: string;
  type: StageType;
  bestOf: number;
  winnerCount: number;
  groups: number;
  session?: Pick<SlotRule, 'startOn' | 'startAt' | 'endAt' | 'duration'>;
};

const NAMES =
  'Okafor Reyes Novak Silva Moreau Hughes Ivanova Chen Rossi Walsh Kaya Lind Mbeki Tanaka Cruz Bauer'.split(
    ' ',
  );

/** What the examples call things. */
export type SampleNames = Record<
  'league' | 'cup' | 'second' | 'openers' | 'groups' | 'finals',
  string
> & {court: (n: number) => string};

/** Fills and draws every stage up front, by the same rules as a real tournament. */
export function draw(
  name: string,
  players: number,
  plans: StagePlan[],
  courts: string[] = [],
): Tournament {
  const participants = NAMES.slice(0, players).map((n, i) => ({id: `p${i + 1}`, name: n}));
  const venues = courts.map((court, i) => ({id: `v${i + 1}`, name: court, description: ''}));

  const stages: Stage[] = [];
  for (const [i, {groups: count, session, ...plan}] of plans.entries()) {
    const previous = stages.at(-1);
    const places = dealIntoGroups(previous ? placesThrough(previous) : [], count);
    const ids = dealIntoGroups(previous ? [] : participants.map(p => p.id), count);
    const groups = ids.map((participantIds, g) => ({
      id: `s${i + 1}g${g + 1}`,
      name: String.fromCharCode(65 + g),
      winnerCount: plan.winnerCount,
      participantIds,
      places: places[g],
    }));
    let matches = generateMatches(plan.type, groups, plan.bestOf);
    if (session) {
      const rule: SlotRule = {
        type: 'include',
        venueIds: venues.map(v => v.id),
        gap: null,
        repeatDays: null,
        endOn: null,
        ...session,
      };
      const order = matches.toSorted((a, b) => a.round - b.round || a.position - b.position);
      const inOrder = plan.type === 'round_robin' ? order : matches;
      const timed = new Map(
        schedule(
          inOrder,
          [rule],
          stages.flatMap(s => s.matches),
        ).map(m => [m.id, m]),
      );
      matches = matches.map(m => timed.get(m.id)!);
    }
    stages.push({id: `s${i + 1}`, ...plan, rules: [], groups, matches});
  }

  return {
    id: 'example',
    name,
    description: '',
    startOn: null,
    endOn: null,
    meta: {},
    isPublic: true,
    isOwner: false,
    venues,
    participants,
    stages,
  };
}

const seed = (id: string | null) => Number(id!.slice(1));

/** Made-up scores. The better seed usually wins, with an upset now and then. */
function score(m: Match) {
  const upset = (seed(m.left) * 3 + seed(m.right) * 5) % 7 === 0;
  const leftWins = seed(m.left) < seed(m.right) !== upset;
  const need = Math.floor(m.bestOf / 2) + 1;
  const game = (left: boolean, i: number) => {
    const loser = 9 + ((seed(m.left) + seed(m.right) * 2 + i * 4) % 10);
    return left ? {left: 21, right: loser} : {left: loser, right: 21};
  };
  const games = Array.from({length: need}, (_, i) => game(leftWins, i));
  // Close matches go the distance.
  if (need > 1 && upset) games.splice(1, 0, game(!leftWins, 7));
  return games;
}

/** Plays every match of one stage and carries the results on. */
export function play(t: Tournament, index: number): Tournament {
  let {stages} = t;
  for (;;) {
    const s = stages[index];
    const next = s.matches.find(m => outcome(m, s.type).state === 'ready');
    if (!next) return {...t, stages};
    const matches = s.matches.map(m => (m === next ? {...m, games: score(m)} : m));
    ({stages} = settle(stages.with(index, {...s, matches})));
  }
}

export const roundRobinExample = (names: SampleNames) =>
  play(
    draw('Round robin', 4, [
      {name: names.league, type: 'round_robin', bestOf: 1, winnerCount: 2, groups: 1},
    ]),
    0,
  );

export const eliminationExample = (names: SampleNames) =>
  play(
    draw('Single elimination', 6, [
      {name: names.cup, type: 'elimination', bestOf: 3, winnerCount: 1, groups: 1},
    ]),
    0,
  );

export const upperLowerExample = (names: SampleNames) =>
  play(
    draw('Upper and lower brackets', 4, [
      {name: names.second, type: 'upper_lower', bestOf: 3, winnerCount: 1, groups: 1},
    ]),
    0,
  );

/** The full example after each step: drawn, then with one more stage played each time. */
export function fullExample(names: SampleNames): Tournament[] {
  const session = (startOn: string, startAt: string, endAt: string, duration: number) => ({
    startOn,
    startAt,
    endAt,
    duration,
  });
  const steps = [
    draw(
      'Harbour Open',
      16,
      [
        {
          name: names.openers,
          type: 'elimination',
          bestOf: 3,
          winnerCount: 1,
          groups: 8,
          session: session('2027-05-15', '09:00', '12:00', 45),
        },
        {
          name: names.groups,
          type: 'round_robin',
          bestOf: 1,
          winnerCount: 2,
          groups: 2,
          session: session('2027-05-15', '13:00', '16:00', 30),
        },
        {
          name: names.finals,
          type: 'upper_lower',
          bestOf: 3,
          winnerCount: 1,
          groups: 1,
          session: session('2027-05-16', '10:00', '17:00', 60),
        },
      ],
      [1, 2].map(names.court),
    ),
  ];
  for (let i = 0; i < 3; i++) steps.push(play(steps[i], i));
  return steps;
}
