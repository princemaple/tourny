import type {Clock, Game, Live, Match, Side, Sport, TeamColor, TeamColors} from './types.ts';

export const SPORTS: Sport[] = ['badminton', 'table_tennis', 'tennis', 'basketball', 'other'];

/** The usual game of the sports that are played to a number of points. */
export const STANDARD: Partial<Record<Sport, Pick<Live, 'to' | 'max'>>> = {
  badminton: {to: 15, max: 21},
  table_tennis: {to: 11, max: null},
  other: {to: 21, max: null},
};

export const TEAM_COLORS: TeamColor[] = [
  'light',
  'dark',
  'blue',
  'red',
  'orange',
  'yellow',
  'green',
  'purple',
];

/** Basketball teams usually play light against dark. */
const usualColors = (sport: Sport): TeamColors =>
  sport === 'basketball' ? {left: 'light', right: 'dark'} : {left: 'blue', right: 'blue'};

export const teamColors = (live: Live): TeamColors => live.colors ?? {left: 'blue', right: 'blue'};

/** The colours both sides last had in this sport, or the usual ones if those are the same. */
export function lastColors(matches: Match[], {left, right}: Match, sport: Sport): TeamColors {
  const usual = usualColors(sport);
  const last = (side: Side, participant: string | null) => {
    const m = matches.findLast(
      o =>
        participant !== null &&
        o.live?.sport === sport &&
        o.live.colors &&
        (o.left === participant || o.right === participant),
    );
    return m ? m.live!.colors![m.left === participant ? 'left' : 'right'] : usual[side];
  };
  const colors = {left: last('left', left), right: last('right', right)};
  return colors.left === colors.right ? usual : colors;
}

/** An empty board with the usual rules of the sport. */
export const newLive = (sport: Sport): Live => ({
  sport,
  first: 'left',
  ...(STANDARD[sport] ?? {to: 1, max: null}),
  noAd: false,
  superTiebreak: false,
  periods: 4,
  colors: usualColors(sport),
  log: '',
});

/**
 * One character per tap, so that undoing is removing the last one:
 * 1 2 3 are points for the left side and 4 5 6 the same for the right, f and g are fouls by the
 * left and right side, and . ends a period, or a game that ran out of time.
 */
export const LOG = /^[1-6fg.]{0,5000}$/;

export type Scoreboard = {
  /** Finished games. In tennis a game of the match is a set, in basketball a whole game. */
  games: Game[];
  done: boolean;
  /** The score of the game being played, as it is called out. */
  points: {left: string; right: string};
  /** Tennis: games won in the current set. */
  set: Game | null;
  tiebreak: boolean;
  server: Side | null;
  /** Basketball: from 1, counting on through overtime. */
  period: number;
  fouls: Game;
  /** The last tap was one after which the sides change ends. */
  changeEnds: boolean;
};

const zero = (): Game => ({left: 0, right: 0});
const other = (side: Side): Side => (side === 'left' ? 'right' : 'left');
const leads = (g: Game, side: Side, by: number) => g[side] - g[other(side)] >= by;

/** Replays the taps by the rules of the sport. Taps after the match is decided do nothing. */
export function scoreboard(live: Live, bestOf: number): Scoreboard {
  const {sport, first, to, max} = live;
  const games: Game[] = [];
  let points = zero();
  let set = zero();
  let fouls = zero();
  let period = 1;
  let done = false;
  let changeEnds = false;
  let served = first;
  /** Tennis games played, tiebreaks included. They decide who serves. */
  let turns = 0;

  const deciding = () => bestOf > 1 && games.length === bestOf - 1;
  const superTiebreak = () => sport === 'tennis' && live.superTiebreak && deciding();
  const tiebreak = () =>
    sport === 'tennis' && (superTiebreak() || (set.left === 6 && set.right === 6));

  const finish = (result: Game) => {
    games.push(result);
    points = zero();
    set = zero();
    fouls = zero();
    period = 1;
    const wins = (side: Side) => games.filter(g => g[side] > g[other(side)]).length;
    const needed = Math.floor(bestOf / 2) + 1;
    done = wins('left') >= needed || wins('right') >= needed || games.length >= bestOf;
  };

  const rally = (side: Side) => {
    points[side]++;
    // Players change ends halfway through the last game: at 8 of 15 or 11 of 21 in badminton, at
    // 5 of 11 in table tennis.
    const middle = Math.ceil((sport === 'badminton' ? to : to - 1) / 2);
    if (sport !== 'other' && deciding() && points[side] === middle && points[other(side)] < middle)
      changeEnds = true;
    if (sport === 'badminton') served = side;
    if ((points[side] >= to && leads(points, side, 2)) || points[side] === max) {
      finish(points);
      changeEnds = !done;
    }
  };

  const tennis = (side: Side) => {
    points[side]++;
    if (tiebreak()) {
      const target = superTiebreak() ? 10 : 7;
      if (points[side] < target || !leads(points, side, 2)) {
        changeEnds = (points.left + points.right) % 6 === 0;
        return;
      }
      if (superTiebreak()) {
        turns++;
        return finish(points);
      }
    } else if (points[side] < 4 || !leads(points, side, live.noAd ? 1 : 2)) return;

    const afterTiebreak = tiebreak();
    points = zero();
    set[side]++;
    turns++;
    const played = set.left + set.right;
    if (afterTiebreak || (set[side] >= 6 && leads(set, side, 2))) finish(set);
    changeEnds = !done && played % 2 === 1;
  };

  const endPeriod = () => {
    const last = period >= live.periods;
    if (last && points.left !== points.right) return finish(points);
    changeEnds = period === live.periods / 2;
    period++;
    // Overtime carries on the fouls of the last period.
    if (!last) fouls = zero();
  };

  for (const tap of live.log) {
    if (done) break;
    changeEnds = false;
    if (sport === 'basketball') {
      if (tap === '.') endPeriod();
      else if (tap === 'f') fouls.left++;
      else if (tap === 'g') fouls.right++;
      else points[+tap <= 3 ? 'left' : 'right'] += ((+tap - 1) % 3) + 1;
    } else if (tap === '1' || tap === '4') {
      (sport === 'tennis' ? tennis : rally)(tap === '1' ? 'left' : 'right');
    } else if (tap === '.' && sport !== 'tennis' && points.left !== points.right) {
      finish(points);
      changeEnds = !done;
    }
  }

  const total = points.left + points.right;
  const alternate = (n: number) => (n % 2 ? other(first) : first);
  const server = (): Side | null => {
    if (done || sport === 'basketball' || sport === 'other') return null;
    if (sport === 'badminton') return served;
    if (sport === 'tennis') return alternate(turns + (tiebreak() ? Math.ceil(total / 2) : 0));
    // Two serves each, then one each once both could win the game with the next point.
    const even = 2 * (to - 1);
    return alternate(games.length + (total < even ? Math.floor(total / 2) : to - 1 + total - even));
  };

  const called = (side: Side) => {
    const mine = points[side];
    const theirs = points[other(side)];
    if (sport !== 'tennis' || tiebreak()) return String(mine);
    if (mine > 3 || theirs > 3) return mine > theirs ? 'AD' : '40';
    return ['0', '15', '30', '40'][mine];
  };

  return {
    games,
    done,
    points: {left: called('left'), right: called('right')},
    set: sport === 'tennis' && !superTiebreak() ? set : null,
    tiebreak: tiebreak(),
    server: server(),
    period,
    fouls,
    changeEnds,
  };
}

export const newClock = (length: number, overtime: number): Clock => ({
  length,
  overtime,
  left: length * 1000,
  since: null,
  before: null,
});

export const timeLeft = ({left, since}: Clock, now: number) =>
  since === null ? left : Math.min(left, Math.max(0, left - (now - since)));

/** What a full timer has in the period being played. */
export const fullTime = ({clock, sport, periods}: Live, {period}: Scoreboard) =>
  1000 * (sport === 'basketball' && period > periods ? clock!.overtime : clock!.length);

/** Whether the match has begun: a point was scored, or its timer was used. */
export const underway = ({log, clock}: Live) =>
  !!log || (!!clock && (clock.since !== null || clock.left !== clock.length * 1000));

/** The match with other taps. The timer is set again for a new period, and put back by undoing. */
export function withLog(live: Live, log: string, bestOf: number, now: number): Live {
  const next = {...live, log};
  const {clock} = live;
  if (!clock) return next;
  const was = scoreboard(live, bestOf);
  const is = scoreboard(next, bestOf);
  const step = is.games.length - was.games.length || is.period - was.period;
  if (!step) return next;
  const left = timeLeft(clock, now);
  if (step < 0) next.clock = {...clock, left: clock.before ?? left, since: null, before: null};
  else if (is.done) next.clock = {...clock, left, since: null, before: null};
  else next.clock = {...clock, left: fullTime(live, is), since: null, before: left};
  return next;
}

export const sameGames = (a: Game[], b: Game[]) =>
  a.length === b.length && a.every((g, i) => g.left === b[i].left && g.right === b[i].right);
