import {sameGames, scoreboard} from '../shared/scoring.ts';
import {settle} from '../shared/standings.ts';
import type {
  Group,
  Live,
  Match,
  Stage,
  StageInput,
  Tournament,
  TournamentInput,
  TournamentSummary,
} from '../shared/types.ts';
import {notFound} from './errors.ts';

type Row = Record<string, any>;

/** Reads a whole tournament, or fails with 404 when `userId` may not see it. */
export async function loadTournament(
  db: D1Database,
  id: string,
  userId: string | null,
): Promise<Tournament> {
  const inStages = 'IN (SELECT id FROM stage WHERE tournament_id = ?1)';
  const [tournaments, venues, participants, stages, pools, members, matches] = await db.batch<Row>(
    [
      'SELECT * FROM tournament WHERE id = ?1',
      'SELECT * FROM venue WHERE tournament_id = ?1 ORDER BY seq',
      'SELECT * FROM participant WHERE tournament_id = ?1 ORDER BY seq',
      'SELECT * FROM stage WHERE tournament_id = ?1 ORDER BY seq',
      `SELECT * FROM pool WHERE stage_id ${inStages} ORDER BY seq`,
      `SELECT pp.* FROM pool_participant pp JOIN pool p ON p.id = pp.pool_id
       WHERE p.stage_id ${inStages} ORDER BY pp.seq`,
      `SELECT m.* FROM match m JOIN pool p ON p.id = m.pool_id
       WHERE m.stage_id ${inStages} ORDER BY p.seq, m.seq`,
    ].map(sql => db.prepare(sql).bind(id)),
  );

  const t = tournaments.results[0];
  const isOwner = !!t && t['user_id'] === userId;
  if (!t || (!isOwner && !t['is_public'])) throw notFound('Tournament');

  const loaded: Tournament = {
    id: t['id'],
    name: t['name'],
    description: t['description'],
    startOn: t['start_on'],
    endOn: t['end_on'],
    meta: JSON.parse(t['meta']),
    isPublic: !!t['is_public'],
    isOwner,
    venues: venues.results.map(v => ({
      id: v['id'],
      name: v['name'],
      description: v['description'],
    })),
    participants: participants.results.map(p => ({id: p['id'], name: p['name']})),
    stages: stages.results.map(s => ({
      id: s['id'],
      name: s['name'],
      type: s['type'],
      bestOf: s['best_of'],
      winnerCount: s['winner_count'],
      rules: JSON.parse(s['rules']),
      groups: pools.results
        .filter(p => p['stage_id'] === s['id'])
        .map(p => ({
          id: p['id'],
          name: p['name'],
          winnerCount: p['winner_count'],
          participantIds: members.results
            .filter(m => m['pool_id'] === p['id'])
            .map(m => m['participant_id']),
          places: JSON.parse(p['places']),
        })),
      matches: matches.results.filter(m => m['stage_id'] === s['id']).map(toMatch),
    })),
  };
  // Who has taken the places of a group is worked out, not stored.
  const {stages: settled} = settle(loaded.stages);
  return {...loaded, stages: loaded.stages.map((s, i) => ({...s, groups: settled[i].groups}))};
}

const toMatch = (m: Row): Match => ({
  id: m['id'],
  groupId: m['pool_id'],
  bracket: m['bracket'],
  round: m['round'],
  position: m['position'],
  seq: m['seq'],
  left: m['left_id'],
  right: m['right_id'],
  leftFeed: m['left_feed'] && JSON.parse(m['left_feed']),
  rightFeed: m['right_feed'] && JSON.parse(m['right_feed']),
  ifNeeded: !!m['if_needed'],
  bestOf: m['best_of'],
  games: JSON.parse(m['games']),
  forfeit: m['forfeit'],
  live: m['live'] && JSON.parse(m['live']),

  startAt: m['start_at'],
  endAt: m['end_at'],
  venueId: m['venue_id'],
});

export async function listTournaments(
  db: D1Database,
  userId: string,
): Promise<TournamentSummary[]> {
  const mine = 'SELECT id FROM tournament WHERE user_id = ?1';
  const [tournaments, stages] = await db.batch<Row>([
    db
      .prepare(
        `SELECT t.*,
           (SELECT count(*) FROM participant p WHERE p.tournament_id = t.id) AS participants,
           (SELECT count(*) FROM match m JOIN stage s ON s.id = m.stage_id
            WHERE s.tournament_id = t.id AND m.if_needed = 0) AS matches,
           (SELECT count(*) FROM match m JOIN stage s ON s.id = m.stage_id
            WHERE s.tournament_id = t.id AND m.if_needed = 0
              AND (m.games <> '[]' OR m.forfeit IS NOT NULL)) AS played
         FROM tournament t WHERE user_id = ?1
         ORDER BY coalesce(start_on, '9999') DESC, created_at DESC`,
      )
      .bind(userId),
    db.prepare(`SELECT * FROM stage WHERE tournament_id IN (${mine}) ORDER BY seq`).bind(userId),
  ]);

  return tournaments.results.map(t => ({
    id: t['id'],
    name: t['name'],
    description: t['description'],
    startOn: t['start_on'],
    endOn: t['end_on'],
    isPublic: !!t['is_public'],
    participantCount: t['participants'],
    matchCount: t['matches'],
    playedCount: t['played'],
    stages: stages.results
      .filter(s => s['tournament_id'] === t['id'])
      .map(s => ({id: s['id'], name: s['name'], type: s['type']})),
  }));
}

// Bulk writes pass their rows as one JSON parameter. That keeps every request to a handful of
// queries, whatever the size of the tournament: D1 limits both queries and bound parameters.

export function saveTournament(
  db: D1Database,
  id: string,
  userId: string,
  {stages, ...t}: TournamentInput,
): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `INSERT INTO tournament (id, user_id, name, description, start_on, end_on, meta)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT (id) DO UPDATE SET name = ?3, description = ?4, start_on = ?5, end_on = ?6,
           meta = ?7`,
      )
      .bind(id, userId, t.name, t.description, t.startOn, t.endOn, JSON.stringify(t.meta)),
    ...saveStages(db, id, stages),
  ];
}

function saveStages(db: D1Database, tournamentId: string, stages: StageInput[]) {
  const rows = JSON.stringify(
    stages.map((s, seq) => ({...s, id: s.id ?? crypto.randomUUID(), seq})),
  );
  return [
    db
      .prepare(
        `DELETE FROM stage WHERE tournament_id = ?1
         AND id NOT IN (SELECT value ->> 'id' FROM json_each(?2))`,
      )
      .bind(tournamentId, rows),
    db
      .prepare(
        `INSERT INTO stage (id, tournament_id, seq, name, type, best_of, winner_count)
         SELECT value ->> 'id', ?1, value ->> 'seq', value ->> 'name', value ->> 'type',
           value ->> 'bestOf', value ->> 'winnerCount'
         FROM json_each(?2) WHERE true
         ON CONFLICT (id) DO UPDATE SET seq = excluded.seq, name = excluded.name,
           type = excluded.type, best_of = excluded.best_of, winner_count = excluded.winner_count`,
      )
      .bind(tournamentId, rows),
  ];
}

export function insertParticipants(db: D1Database, tournamentId: string, names: string[]) {
  const rows = names.map((name, i) => ({id: crypto.randomUUID(), name, i}));
  return db
    .prepare(
      `INSERT INTO participant (id, tournament_id, name, seq)
       SELECT value ->> 'id', ?1, value ->> 'name', value ->> 'i' +
         (SELECT coalesce(max(seq) + 1, 0) FROM participant WHERE tournament_id = ?1)
       FROM json_each(?2)`,
    )
    .bind(tournamentId, JSON.stringify(rows));
}

export function orderParticipants(db: D1Database, tournamentId: string, ids: string[]) {
  return db
    .prepare(
      `UPDATE participant SET seq = j.key FROM json_each(?2) j
       WHERE participant.id = j.value AND participant.tournament_id = ?1`,
    )
    .bind(tournamentId, JSON.stringify(ids));
}

export const deleteMatches = (db: D1Database, stageIds: string[]) =>
  db
    .prepare('DELETE FROM match WHERE stage_id IN (SELECT value FROM json_each(?1))')
    .bind(JSON.stringify(stageIds));

export type Members = Pick<Group, 'id' | 'participantIds' | 'places'>;

export function setMembers(db: D1Database, stageId: string, groups: Members[]) {
  const rows = groups.flatMap(g =>
    g.places.length ? [] : g.participantIds.map((p, seq) => ({g: g.id, p, seq})),
  );
  return [
    db
      .prepare(
        'DELETE FROM pool_participant WHERE pool_id IN (SELECT id FROM pool WHERE stage_id = ?1)',
      )
      .bind(stageId),
    db
      .prepare(
        `INSERT INTO pool_participant (pool_id, participant_id, seq)
         SELECT value ->> 'g', value ->> 'p', value ->> 'seq' FROM json_each(?1)`,
      )
      .bind(JSON.stringify(rows)),
    db
      .prepare(
        `UPDATE pool SET places = coalesce(
           (SELECT j.value -> 'places' FROM json_each(?2) j WHERE j.value ->> 'id' = pool.id), '[]')
         WHERE stage_id = ?1`,
      )
      .bind(stageId, JSON.stringify(groups.map(({id, places}) => ({id, places})))),
  ];
}

export function insertGroup(db: D1Database, stage: Stage, id: string) {
  const taken = new Set(stage.groups.map(g => g.name));
  const letters = Array.from({length: 26}, (_, i) => String.fromCharCode(65 + i));
  const name = letters.find(l => !taken.has(l)) ?? String(stage.groups.length + 1);
  return db
    .prepare(
      `INSERT INTO pool (id, stage_id, name, winner_count, seq)
       SELECT ?1, ?2, ?3, ?4, coalesce(max(seq) + 1, 0) FROM pool WHERE stage_id = ?2`,
    )
    .bind(id, stage.id, name, stage.winnerCount);
}

export const insertMatches = (db: D1Database, stageId: string, matches: Match[]) =>
  db
    .prepare(
      `INSERT INTO match (id, stage_id, pool_id, bracket, round, position, seq, left_id, right_id,
         left_feed, right_feed, if_needed, best_of)
       SELECT value ->> 'id', ?1, value ->> 'groupId', value ->> 'bracket', value ->> 'round',
         value ->> 'position', value ->> 'seq', value ->> 'left', value ->> 'right',
         value ->> 'leftFeed', value ->> 'rightFeed', value ->> 'ifNeeded', value ->> 'bestOf'
       FROM json_each(?2)`,
    )
    .bind(stageId, JSON.stringify(matches));

/** Writes the parts of matches that change after they were generated. */
export const updateMatches = (db: D1Database, stageId: string, matches: Match[]) =>
  db
    .prepare(
      `UPDATE match SET left_id = j.value ->> 'left', right_id = j.value ->> 'right',
         best_of = j.value ->> 'bestOf', games = j.value -> 'games',
         forfeit = j.value ->> 'forfeit', live = j.value ->> 'live', start_at = j.value ->> 'startAt',
         end_at = j.value ->> 'endAt', venue_id = j.value ->> 'venueId'
       FROM json_each(?2) j WHERE match.id = j.value ->> 'id' AND match.stage_id = ?1`,
    )
    .bind(stageId, JSON.stringify(matches));

/**
 * Saves the taps of a match when no game was finished or reopened by them, which is nearly always.
 * That spares reading and settling the whole tournament for every point. False when it doesn't
 * apply.
 */
export async function saveTaps(
  db: D1Database,
  tournamentId: string,
  matchId: string,
  userId: string,
  live: Live,
): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT m.best_of, m.games FROM match m
       JOIN stage s ON s.id = m.stage_id JOIN tournament t ON t.id = s.tournament_id
       WHERE m.id = ? AND t.id = ? AND t.user_id = ? AND m.forfeit IS NULL
         AND m.left_id IS NOT NULL AND m.right_id IS NOT NULL`,
    )
    .bind(matchId, tournamentId, userId)
    .first<{best_of: number; games: string}>();
  if (!row || !sameGames(scoreboard(live, row.best_of).games, JSON.parse(row.games))) return false;
  await db
    .prepare('UPDATE match SET live = ? WHERE id = ?')
    .bind(JSON.stringify(live), matchId)
    .run();
  return true;
}

/** Whether this user, or a guest, may look at the tournament. */
export const maySee = async (db: D1Database, id: string, userId: string | null) =>
  !!(await db
    .prepare('SELECT 1 FROM tournament WHERE id = ? AND (is_public = 1 OR user_id = ?)')
    .bind(id, userId)
    .first());
