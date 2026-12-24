import {describe, expect, it} from 'vitest';

import {lastColors, newClock, scoreboard, timeLeft, underway, withLog} from './scoring.ts';
import type {Live, Match, TeamColors} from './types.ts';

const base: Live = {
  sport: 'badminton',
  first: 'left',
  to: 15,
  max: 21,

  noAd: false,
  superTiebreak: false,
  periods: 4,
  log: '',
};
const L = (n: number) => '1'.repeat(n);
const R = (n: number) => '4'.repeat(n);
/** Points turn by turn, ending level at n each. */
const level = (n: number) => '14'.repeat(n);
const board = (change: Partial<Live>, bestOf = 3) => scoreboard({...base, ...change}, bestOf);

describe('badminton', () => {
  it('needs two points clear, up to the cap', () => {
    expect(board({log: L(14)}).games).toEqual([]);
    expect(board({log: L(15)}).games).toEqual([{left: 15, right: 0}]);
    expect(board({log: level(14) + '1'}).games).toEqual([]);
    expect(board({log: level(14) + '11'}).games).toEqual([{left: 16, right: 14}]);
    expect(board({log: level(20) + '4'}).games).toEqual([{left: 20, right: 21}]);
    expect(board({to: 21, max: 30, log: level(20) + '1'}).games).toEqual([]);
    expect(board({to: 21, max: 30, log: level(29) + '1'}).games).toEqual([{left: 30, right: 29}]);
  });

  it('lets the winner of the rally serve', () => {
    expect(board({}).server).toBe('left');
    expect(board({log: '14'}).server).toBe('right');
    expect(board({log: L(15)}).server).toBe('left');
  });

  it('changes ends after each game and halfway through the third', () => {
    expect(board({log: L(15)}).changeEnds).toBe(true);
    expect(board({log: L(8)}).changeEnds).toBe(false);
    const third = L(15) + R(15);
    expect(board({log: third + L(8)}).changeEnds).toBe(true);
    expect(board({log: third + L(9)}).changeEnds).toBe(false);
    expect(board({log: third + L(8) + R(8)}).changeEnds).toBe(false);
    expect(board({to: 21, max: 30, log: L(21) + R(21) + L(11)}).changeEnds).toBe(true);
  });

  it('stops once the match is won', () => {
    const won = board({log: L(30) + R(9)});
    expect(won).toMatchObject({done: true, server: null, changeEnds: false});
    expect(won.games).toHaveLength(2);
    expect(won.points).toEqual({left: '0', right: '0'});
  });
});

describe('table tennis', () => {
  const play = (log: string, bestOf = 5) =>
    board({sport: 'table_tennis', to: 11, max: null, log}, bestOf);

  it('has no cap', () => {
    expect(play(L(11)).games).toHaveLength(1);
    expect(play(level(30) + '1').games).toEqual([]);
    expect(play(level(30) + '11').games).toEqual([{left: 32, right: 30}]);
  });

  it('changes server every two points, every point from 10 all, and between games', () => {
    const servers = (log: string) =>
      [...log].map((_, i) => play(log.slice(0, i)).server![0]).join('');
    expect(servers(level(12))).toBe('llrrllrrllrrllrrllrrlrlr');
    expect(play(L(11)).server).toBe('right');
  });

  it('changes ends at 5 in the last game', () => {
    const four = L(11) + R(11) + L(11) + R(11);
    expect(play(four + L(5)).changeEnds).toBe(true);
    expect(play(L(5)).changeEnds).toBe(false);
  });
});

describe('games to any number of points', () => {
  const play = (to: number, max: number | null, log: string) =>
    board({sport: 'other', to, max, log}).games;

  it('needs two clear, unless the maximum is reached', () => {
    expect(play(25, null, level(24) + '1')).toEqual([]);
    expect(play(25, null, level(24) + '11')).toEqual([{left: 26, right: 24}]);
    expect(play(9, 10, level(9) + '4')).toEqual([{left: 9, right: 10}]);
    // The same number for both means the first to get there wins.
    expect(play(21, 21, level(20) + '1')).toEqual([{left: 21, right: 20}]);
    expect(play(1, 1, '4')).toEqual([{left: 0, right: 1}]);
  });

  it('works for the known sports too', () => {
    const short = {to: 7, max: 9, log: level(8) + '1'};
    expect(board(short).games).toEqual([{left: 9, right: 8}]);
    expect(board({...short, sport: 'table_tennis'}).games).toEqual([{left: 9, right: 8}]);
    expect(board({sport: 'other', log: L(3)}).server).toBeNull();
  });
});

describe('tennis', () => {
  const play = (log: string, change: Partial<Live> = {}, bestOf = 3) =>
    board({sport: 'tennis', to: 1, log, ...change}, bestOf);
  const G = L(4);
  const H = R(4);
  const sixAll = (G + H).repeat(6);

  it('calls the points', () => {
    const called = (log: string) => Object.values(play(log).points).join('-');
    expect(['', '1', '114', '1114', level(3), level(3) + '1', level(4)].map(called)).toEqual([
      '0-0',
      '15-0',
      '30-15',
      '40-15',
      '40-40',
      'AD-40',
      '40-40',
    ]);
    expect(play(level(3) + '11').set).toEqual({left: 1, right: 0});
    expect(play(level(3) + '4', {noAd: true}).set).toEqual({left: 0, right: 1});
  });

  it('wins a set by two games, or in a tiebreak', () => {
    expect(play(G.repeat(6)).games).toEqual([{left: 6, right: 0}]);
    expect(play((G + H).repeat(5) + G).games).toEqual([]);
    expect(play((G + H).repeat(5) + G + G).games).toEqual([{left: 7, right: 5}]);
    expect(play(sixAll)).toMatchObject({tiebreak: true, points: {left: '0', right: '0'}});
    expect(play(sixAll + L(7)).games).toEqual([{left: 7, right: 6}]);
    expect(play(sixAll + level(6) + '1').games).toEqual([]);
    expect(play(sixAll + level(6) + '44').games).toEqual([{left: 6, right: 7}]);
  });

  it('can replace the deciding set with a tiebreak to 10', () => {
    const oneAll = G.repeat(6) + H.repeat(6);
    const live = {superTiebreak: true};
    expect(play(oneAll, live)).toMatchObject({tiebreak: true, set: null});
    expect(play(oneAll + L(9), live).done).toBe(false);
    expect(play(oneAll + L(10), live)).toMatchObject({done: true});
    expect(play(oneAll + L(10), live).games.at(-1)).toEqual({left: 10, right: 0});
    // A match of one set has no deciding set to replace.
    expect(play('', live, 1).tiebreak).toBe(false);
  });

  it('alternates the serve by game, and 1-2-2 in a tiebreak', () => {
    expect(play(G).server).toBe('right');
    expect(play(G + H).server).toBe('left');
    const servers = [...level(4)].map((_, i) => play(sixAll + level(4).slice(0, i)).server![0]);
    expect(servers.join('')).toBe('lrrllrrl');
    // Whoever received first in the tiebreak starts the next set.
    expect(play(sixAll + L(7)).server).toBe('right');
  });

  it('changes ends after odd games and every six points of a tiebreak', () => {
    expect(play(G).changeEnds).toBe(true);
    expect(play(G + G).changeEnds).toBe(false);
    expect(play(G.repeat(6)).changeEnds).toBe(false);
    expect(play(sixAll + level(3)).changeEnds).toBe(true);
    expect(play(sixAll + L(7)).changeEnds).toBe(true);
  });
});

describe('basketball', () => {
  const play = (log: string, change: Partial<Live> = {}, bestOf = 1) =>
    board({sport: 'basketball', to: 1, log, ...change}, bestOf);

  it('adds up points, and counts fouls by period', () => {
    const b = play('123456ffg');
    expect(b).toMatchObject({points: {left: '6', right: '6'}, fouls: {left: 2, right: 1}});
    expect(play('ffg.')).toMatchObject({period: 2, fouls: {left: 0, right: 0}});
  });

  it('ends after the last period, with overtime when tied', () => {
    expect(play('2...')).toMatchObject({done: false, period: 4});
    expect(play('2....')).toMatchObject({done: true, games: [{left: 2, right: 0}]});
    expect(play('2..', {periods: 2}).done).toBe(true);
    const tied = play('25...f.');
    expect(tied).toMatchObject({done: false, period: 5, fouls: {left: 1, right: 0}});
    expect(play('25...f.3.').games).toEqual([{left: 5, right: 2}]);
  });

  it('changes ends at half-time and plays a series game by game', () => {
    expect(['.', '..', '...'].map(log => play(log).changeEnds)).toEqual([false, true, false]);
    expect(play('1....', {}, 3)).toMatchObject({done: false, period: 1});
    expect(play('1....1....', {}, 3).done).toBe(true);
  });
});

describe('team colours', () => {
  const match = (left: string | null, right: string | null, colors?: TeamColors) =>
    ({left, right, live: colors ? {...base, sport: 'basketball', colors} : null}) as Match;
  const usual = {left: 'light', right: 'dark'};

  it('starts basketball as light against dark, and others the same', () => {
    expect(lastColors([], match('a', 'b'), 'basketball')).toEqual(usual);
    expect(lastColors([], match('a', 'b'), 'tennis')).toEqual({left: 'blue', right: 'blue'});
  });

  it('keeps what a team wore last, on whichever side it is now', () => {
    const played = [match('a', 'b', {left: 'red', right: 'dark'})];
    expect(lastColors(played, match('c', 'a'), 'basketball')).toEqual({
      left: 'light',
      right: 'red',
    });
    expect(lastColors(played, match('a', 'c'), 'tennis')).toEqual({left: 'blue', right: 'blue'});
    // Both would be dark.
    expect(lastColors(played, match('b', 'c'), 'basketball')).toEqual(usual);
    expect(lastColors(played, match(null, null), 'basketball')).toEqual(usual);
  });
});

describe('timer', () => {
  const clock = newClock(600, 300);
  const running = {...clock, since: 1000};

  it('counts down while running, and never outside its range', () => {
    expect(timeLeft(clock, 99_000)).toBe(600_000);
    expect(timeLeft(running, 31_000)).toBe(570_000);
    expect(timeLeft(running, 9_000_000)).toBe(0);
    // A viewer whose clock is behind.
    expect(timeLeft(running, 0)).toBe(600_000);
  });

  it('counts as begun once the timer was used', () => {
    expect(underway(base)).toBe(false);
    expect(underway({...base, clock})).toBe(false);
    expect(underway({...base, clock: running})).toBe(true);
    expect(underway({...base, clock: {...clock, left: 5000}})).toBe(true);
    expect(underway({...base, log: '1'})).toBe(true);
  });

  it('is set again for each period, and put back by undo', () => {
    const match: Live = {...base, sport: 'basketball', log: '25', clock: running};
    expect(withLog(match, '251', 1, 61_000).clock).toEqual(running);
    const second = withLog(match, '25.', 1, 591_000);
    expect(second.clock).toEqual({...clock, before: 10_000});
    expect(withLog(second, '25', 1, 700_000).clock).toEqual({...clock, left: 10_000});
    const extra = withLog({...match, log: '25...'}, '25....', 1, 601_000);
    expect(extra.clock).toMatchObject({left: 300_000, since: null});
  });

  it('stops when the match is decided', () => {
    const match: Live = {...base, sport: 'basketball', log: '3...', clock: running};
    const over = withLog(match, '3....', 1, 591_000);
    expect(over.clock).toEqual({...clock, left: 10_000});
    expect(withLog(over, '3...', 1, 700_000).clock).toEqual({...clock, left: 10_000});
  });

  it('lets a game end early for whoever leads', () => {
    expect(board({log: '114.'}).games).toEqual([{left: 2, right: 1}]);
    expect(board({log: '14.'}).games).toEqual([]);
    expect(board({log: '114.4.'})).toMatchObject({done: false, points: {left: '0', right: '0'}});
    expect(board({sport: 'tennis', log: '1.'})).toMatchObject({games: [], points: {left: '15'}});
    const next = withLog({...base, log: '1', clock: running}, '1.', 3, 601_000);
    expect(next.clock).toEqual({...clock, before: 0});
  });
});
