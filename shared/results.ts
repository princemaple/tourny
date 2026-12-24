import type {Problem} from './errors.ts';
import {underway} from './scoring.ts';
import type {Feed, Match, Place, Side, StageType} from './types.ts';

export type Outcome = {
  state: 'waiting' | 'ready' | 'live' | 'done' | 'skipped';
  winner: Side | null;
  score: {left: number; right: number};
};

type Scored = Pick<Match, 'left' | 'right' | 'games' | 'forfeit' | 'bestOf'> &
  Partial<Pick<Match, 'live'>>;

/** Works out where a match stands from its recorded games. A drawn match is done with no winner. */
export function outcome(m: Scored, type: StageType): Outcome {
  const score = {left: 0, right: 0};
  for (const g of m.games) {
    if (g.left > g.right) score.left++;
    if (g.right > g.left) score.right++;
  }

  if (!m.left || !m.right) {
    return {state: 'waiting', winner: null, score};
  }
  if (m.forfeit) {
    return {state: 'done', winner: other(m.forfeit), score};
  }

  const needed = Math.floor(m.bestOf / 2) + 1;
  const allPlayed = m.games.length >= m.bestOf;
  const leader = score.left === score.right ? null : score.left > score.right ? 'left' : 'right';

  if (score.left >= needed || score.right >= needed || (allPlayed && leader)) {
    return {state: 'done', winner: leader, score};
  }
  if (allPlayed && type === 'round_robin') {
    return {state: 'done', winner: null, score};
  }
  return {state: hasResult(m) ? 'live' : 'ready', winner: null, score};
}

export const other = (side: Side): Side => (side === 'left' ? 'right' : 'left');

/** Points scored in an unfinished game count: they would be lost just the same. */
export const hasResult = (m: Pick<Match, 'games' | 'forfeit'> & Partial<Pick<Match, 'live'>>) =>
  m.games.length > 0 || m.forfeit !== null || (!!m.live && underway(m.live));

/** Explains why a score can't be saved, or returns null when it is fine. */
export function scoreError(m: Scored, type: StageType): Problem | null {
  if (!hasResult(m)) return null;
  if (!m.left || !m.right) return {code: 'waiting'};
  if (m.forfeit) return null;
  if (m.games.length > m.bestOf) return {code: 'tooManyGames', params: {max: m.bestOf}};

  const needed = Math.floor(m.bestOf / 2) + 1;
  const early = outcome({...m, games: m.games.slice(0, -1)}, type).score;
  if (Math.max(early.left, early.right) >= needed) {
    return {code: 'gamesAfterWin'};
  }
  if (type !== 'round_robin' && m.games.length === m.bestOf && !outcome(m, type).winner) {
    return {code: 'needsWinner'};
  }
  return null;
}

/**
 * Moves winners and losers along the bracket. A result is dropped when the participants it was
 * recorded for are no longer the ones playing that match. `whoTook` answers for places in earlier
 * stages.
 */
export function advance(
  matches: Match[],
  type: StageType,
  whoTook: (place: Place) => string | null = () => null,
): {matches: Match[]; dropped: Match[]} {
  const byId = new Map<string, Match>();
  const dropped: Match[] = [];

  const take = (feed: Feed): string | null => {
    if (!('matchId' in feed)) return whoTook(feed);
    const source = byId.get(feed.matchId);
    const winner = source && outcome(source, type).winner;
    return winner ? source[feed.take === 'winner' ? winner : other(winner)] : null;
  };

  for (const m of [...matches].sort((a, b) => a.seq - b.seq)) {
    let left = m.leftFeed ? take(m.leftFeed) : m.left;
    let right = m.rightFeed ? take(m.rightFeed) : m.right;

    if (m.ifNeeded && !isNeeded(m, byId, type)) {
      left = right = null;
    }

    const moved = left !== m.left || right !== m.right;
    if (moved && hasResult(m)) dropped.push(m);
    byId.set(m.id, moved ? {...m, left, right, games: [], forfeit: null, live: null} : m);
  }

  return {matches: matches.map(m => byId.get(m.id)!), dropped};
}

const firstFinal = (m: Match, byId: Map<string, Match>) =>
  m.leftFeed && 'matchId' in m.leftFeed ? byId.get(m.leftFeed.matchId) : undefined;

/** The deciding grand final is on only if the upper-bracket winner (left) lost the first one. */
export function isNeeded(m: Match, byId: Map<string, Match>, type: StageType): boolean {
  const first = firstFinal(m, byId);
  return !!first && outcome(first, type).winner === 'right';
}

/** Like `outcome`, but knows that an unneeded deciding final will never be played. */
export function matchState(m: Match, byId: Map<string, Match>, type: StageType): Outcome {
  const result = outcome(m, type);
  if (m.ifNeeded && result.state === 'waiting') {
    const first = firstFinal(m, byId);
    if (first && outcome(first, type).winner === 'left') return {...result, state: 'skipped'};
  }
  return result;
}

export const indexMatches = (matches: Match[]) => new Map(matches.map(m => [m.id, m]));

export function isComplete(matches: Match[], type: StageType): boolean {
  const byId = indexMatches(matches);
  return matches.every(m => ['done', 'skipped'].includes(matchState(m, byId, type).state));
}
