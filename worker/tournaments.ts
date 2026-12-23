import {Hono} from 'hono';
import type {Context} from 'hono';

import type {ErrorCode, Problem} from '../shared/errors.ts';
import {generateMatches} from '../shared/generate.ts';
import type {Params} from '../shared/message.ts';
import {hasResult, scoreError} from '../shared/results.ts';
import {sameGames, scoreboard} from '../shared/scoring.ts';
import {dealIntoGroups, groupSize, placesThrough, settle} from '../shared/standings.ts';
import type {Group, Match, Place, Stage, Tournament} from '../shared/types.ts';
import {requireUser} from './auth.ts';
import type {App} from './env.ts';
import {AppError, invalid, notFound} from './errors.ts';
import {room, tell} from './live.ts';
import * as store from './store.ts';
import * as check from './validate.ts';

const MAX_PARTICIPANTS = 256;
const MAX_GROUPS = 64;
/** A round robin of 256 would be 32,640 matches. */
const MAX_MATCHES = 5000;

const find = <T extends {id: string}>(items: T[], id: string, what: string): T => {
  const item = items.find(i => i.id === id);
  if (!item) throw notFound(what);
  return item;
};

async function owned(c: Context<App>): Promise<Tournament> {
  const user = requireUser(c);
  const t = await store.loadTournament(c.env.DB, c.req.param('id')!, user.id);
  if (!t.isOwner) throw notFound('Tournament');
  return t;
}

/** Every change answers with the whole tournament, so the client never has to merge anything. */
async function commit(c: Context<App>, id: string, statements: D1PreparedStatement[]) {
  if (statements.length) {
    await c.env.DB.batch(statements);
    tell(c, id, {type: 'changed'});
  }

  return c.json(await store.loadTournament(c.env.DB, id, c.get('user')!.id));
}

/** Asks before throwing away recorded results. */
function confirmLoss(c: Context<App>, matches: Match[], code: ErrorCode, params?: Params) {
  const count = matches.filter(hasResult).length;
  if (count && c.req.query('force') !== '1') throw new AppError(409, code, {...params, count});
}

/**
 * Saves a change to the stages along with everything that follows from it: `stages` is how they
 * look after `statements`, before results are carried on. Asks first when that costs results.
 */
function commitStages(
  c: Context<App>,
  t: Tournament,
  reason: ErrorCode | Problem,
  stages: Stage[],
  statements: D1PreparedStatement[],
  edited?: Match,
) {
  const settled = settle(stages).stages;
  const before = new Map(t.stages.flatMap(s => s.matches).map(m => [m.id, m]));
  const after = new Map(settled.flatMap(s => s.matches).map(m => [m.id, m]));
  const keeps = (m: Match | undefined) => !!m && hasResult(m);
  const {code, params}: Problem = typeof reason === 'string' ? {code: reason} : reason;
  confirmLoss(
    c,
    [...before.values()].filter(m => m.id !== edited?.id && !keeps(after.get(m.id))),
    code,
    params,
  );
  const updates = settled.flatMap(s => {
    const changed = s.matches.filter(m => before.has(m.id) && before.get(m.id) !== m);
    return changed.length ? [store.updateMatches(c.env.DB, s.id, changed)] : [];
  });
  return commit(c, t.id, [...statements, ...updates]);
}

const withStage = (t: Tournament, s: Stage, change: Partial<Stage>) =>
  t.stages.map(old => (old.id === s.id ? {...old, ...change} : old));

const body = async (c: Context<App>) => check.object(await c.req.json());

export const tournaments = new Hono<App>()
  .get('/', async c => c.json(await store.listTournaments(c.env.DB, requireUser(c).id)))

  .post('/', async c => {
    const user = requireUser(c);
    const input = check.tournamentInput(await c.req.json());
    const id = crypto.randomUUID();
    const stages = input.stages.map(s => ({...s, id: undefined}));
    return commit(c, id, store.saveTournament(c.env.DB, id, user.id, {...input, stages}));
  })

  .get('/:id', async c =>
    c.json(await store.loadTournament(c.env.DB, c.req.param('id'), c.get('user')?.id ?? null)),
  )

  /** Live scores, over a WebSocket. */
  .get('/:id/live', async c => {
    if (c.req.header('upgrade') !== 'websocket') return c.body(null, 426);
    const id = c.req.param('id');
    if (!(await store.maySee(c.env.DB, id, c.get('user')?.id ?? null))) {
      throw notFound('Tournament');
    }
    return room(id).fetch(c.req.raw);
  })

  .put('/:id', async c => {
    const t = await owned(c);
    const input = check.tournamentInput(await c.req.json());
    for (const s of input.stages) if (s.id) find(t.stages, s.id, 'Stage');
    const ids = input.stages.map(s => s.id).filter(Boolean);
    if (new Set(ids).size !== ids.length) throw invalid('stageTwice');

    const retyped = t.stages.filter(s =>
      input.stages.some(i => i.id === s.id && i.type !== s.type),
    );
    const stages = input.stages.flatMap(({id, type}) => {
      const old = t.stages.find(s => s.id === id);
      return old ? [{...old, type, matches: old.type === type ? old.matches : []}] : [];
    });
    return commitStages(c, t, 'loseEdit', stages, [
      ...store.saveTournament(c.env.DB, t.id, requireUser(c).id, input),
      store.deleteMatches(
        c.env.DB,
        retyped.map(s => s.id),
      ),
    ]);
  })

  .delete('/:id', async c => {
    const t = await owned(c);
    await c.env.DB.prepare('DELETE FROM tournament WHERE id = ?').bind(t.id).run();
    c.executionCtx.waitUntil(room(t.id).closeAll());
    return c.json({});
  })

  .put('/:id/sharing', async c => {
    const t = await owned(c);
    const isPublic = (await body(c))['isPublic'] === true;
    await c.env.DB.prepare('UPDATE tournament SET is_public = ? WHERE id = ?')
      .bind(+isPublic, t.id)
      .run();
    if (!isPublic) c.executionCtx.waitUntil(room(t.id).closeAll());
    return commit(c, t.id, []);
  })

  .post('/:id/participants', async c => {
    const t = await owned(c);
    const names = check
      .list((await body(c))['names'], 'Participants', MAX_PARTICIPANTS)
      .map(n => check.text(n, 'Name', 100));
    if (!names.length) throw invalid('enterName');
    if (t.participants.length + names.length > MAX_PARTICIPANTS) {
      throw invalid('maxParticipants', {max: MAX_PARTICIPANTS});
    }
    return commit(c, t.id, [store.insertParticipants(c.env.DB, t.id, names)]);
  })

  .put('/:id/participants/order', async c => {
    const t = await owned(c);
    const ids = check.list((await body(c))['ids'], 'Participants', MAX_PARTICIPANTS) as string[];
    return commit(c, t.id, [store.orderParticipants(c.env.DB, t.id, ids)]);
  })

  .put('/:id/participants/:pid', async c => {
    const t = await owned(c);
    const p = find(t.participants, c.req.param('pid'), 'Participant');
    const name = check.text((await body(c))['name'], 'Name', 100);
    return commit(c, t.id, [
      c.env.DB.prepare('UPDATE participant SET name = ? WHERE id = ?').bind(name, p.id),
    ]);
  })

  .delete('/:id/participants/:pid', async c => {
    const t = await owned(c);
    const p = find(t.participants, c.req.param('pid'), 'Participant');
    // Stages they were put in have to be drawn again without them. A place they had taken is free.
    const affected = t.stages.filter(s =>
      s.groups.some(g => !g.places.length && g.participantIds.includes(p.id)),
    );
    const stages = t.stages.map(s =>
      affected.includes(s)
        ? {
            ...s,
            matches: [],
            groups: s.groups.map(g => ({
              ...g,
              participantIds: g.participantIds.filter(id => id !== p.id),
            })),
          }
        : s,
    );
    return commitStages(c, t, {code: 'loseParticipant', params: {name: p.name}}, stages, [
      store.deleteMatches(
        c.env.DB,
        affected.map(s => s.id),
      ),
      c.env.DB.prepare('DELETE FROM participant WHERE id = ?').bind(p.id),
    ]);
  })

  .post('/:id/venues', async c => {
    const t = await owned(c);
    if (t.venues.length >= 100) throw invalid('maxVenues', {max: 100});
    const input = await body(c);
    return commit(c, t.id, [
      c.env.DB.prepare(
        `INSERT INTO venue (id, tournament_id, name, description, seq)
         SELECT ?1, ?2, ?3, ?4, coalesce(max(seq) + 1, 0) FROM venue WHERE tournament_id = ?2`,
      ).bind(
        crypto.randomUUID(),
        t.id,
        check.text(input['name'], 'Name', 100),
        check.text(input['description'], 'Description', 1000, false),
      ),
    ]);
  })

  .put('/:id/venues/:vid', async c => {
    const t = await owned(c);
    const v = find(t.venues, c.req.param('vid'), 'Venue');
    const input = await body(c);
    return commit(c, t.id, [
      c.env.DB.prepare('UPDATE venue SET name = ?, description = ? WHERE id = ?').bind(
        check.text(input['name'], 'Name', 100),
        check.text(input['description'], 'Description', 1000, false),
        v.id,
      ),
    ]);
  })

  .delete('/:id/venues/:vid', async c => {
    const t = await owned(c);
    const v = find(t.venues, c.req.param('vid'), 'Venue');
    return commit(c, t.id, [c.env.DB.prepare('DELETE FROM venue WHERE id = ?').bind(v.id)]);
  })

  .post('/:id/stages/:sid/groups', async c => {
    const t = await owned(c);
    const s = find(t.stages, c.req.param('sid'), 'Stage');
    if (s.groups.length >= MAX_GROUPS) throw invalid('maxGroups', {max: MAX_GROUPS});
    return commit(c, t.id, [store.insertGroup(c.env.DB, s, crypto.randomUUID())]);
  })

  .put('/:id/stages/:sid/groups/:gid', async c => {
    const t = await owned(c);
    const g = find(find(t.stages, c.req.param('sid'), 'Stage').groups, c.req.param('gid'), 'Group');
    const input = await body(c);
    return commit(c, t.id, [
      c.env.DB.prepare('UPDATE pool SET name = ?, winner_count = ? WHERE id = ?').bind(
        check.text(input['name'], 'Name', 50),
        check.int(input['winnerCount'], 'Number going through', 1, MAX_PARTICIPANTS),
        g.id,
      ),
    ]);
  })

  .delete('/:id/stages/:sid/groups/:gid', async c => {
    const t = await owned(c);
    const s = find(t.stages, c.req.param('sid'), 'Stage');
    const g = find(s.groups, c.req.param('gid'), 'Group');
    const stages = withStage(t, s, {
      groups: s.groups.filter(other => other !== g),
      matches: s.matches.filter(m => m.groupId !== g.id),
    });
    return commitStages(c, t, {code: 'loseGroup', params: {name: g.name}}, stages, [
      c.env.DB.prepare('DELETE FROM pool WHERE id = ?').bind(g.id),
    ]);
  })

  /** Sets who is in which group, and their seeding. */
  .put('/:id/stages/:sid/members', async c => {
    const t = await owned(c);
    const s = find(t.stages, c.req.param('sid'), 'Stage');
    const known = new Set(t.participants.map(p => p.id));
    const before = t.stages[t.stages.indexOf(s) - 1];
    const groups = check.list((await body(c))['groups'], 'Groups', MAX_GROUPS).map(v => {
      const g = check.object(v, 'Group');
      return {
        id: find(s.groups, g['id'] as string, 'Group').id,
        participantIds: check.list(
          g['participantIds'],
          'Participants',
          MAX_PARTICIPANTS,
        ) as string[],
        places: check.places(g['places'], MAX_PARTICIPANTS),
      };
    });
    if (groups.some(g => g.participantIds.length && g.places.length)) {
      throw invalid('mixedGroup');
    }
    const places = groups.flatMap(g => g.places);
    for (const p of places) find(before?.groups ?? [], p.groupId, 'Group');
    if (new Set(places.map(p => `${p.groupId} ${p.rank}`)).size !== places.length) {
      throw invalid('placeTwice');
    }
    const all = groups.flatMap(g => g.participantIds);
    if (!all.every(id => known.has(id))) throw notFound('Participant');
    if (new Set(all).size !== all.length) throw invalid('twoGroups');
    return assign(c, t, s, groups);
  })

  /** Deals everyone who should play this stage into its groups. */
  .post('/:id/stages/:sid/fill', async c => {
    const t = await owned(c);
    const s = find(t.stages, c.req.param('sid'), 'Stage');
    const previous = t.stages[t.stages.indexOf(s) - 1];
    if (previous && !previous.groups.length) {
      throw invalid('groupsFirst', {stage: previous.name});
    }
    if (!previous && !t.participants.length) {
      throw invalid('participantsFirst');
    }
    const places = previous ? placesThrough(previous) : [];
    if (places.length > MAX_PARTICIPANTS) {
      throw invalid('tooManyThrough', {
        count: places.length,
        stage: previous!.name,
        max: MAX_PARTICIPANTS,
      });
    }

    const setup: D1PreparedStatement[] = [];
    let groupIds = s.groups.map(g => g.id);
    if (!groupIds.length) {
      groupIds = [crypto.randomUUID()];
      setup.push(store.insertGroup(c.env.DB, s, groupIds[0]));
    }
    // Places rather than names, so that a stage can be drawn before the one that feeds it is over.
    const dealtPlaces = dealIntoGroups<Place>(places, groupIds.length);
    const dealt = dealIntoGroups(previous ? [] : t.participants.map(p => p.id), groupIds.length);
    return assign(
      c,
      t,
      s,
      groupIds.map((id, i) => ({id, participantIds: dealt[i], places: dealtPlaces[i]})),
      setup,
    );
  })

  .post('/:id/stages/:sid/matches', async c => {
    const t = await owned(c);
    const s = find(t.stages, c.req.param('sid'), 'Stage');
    const small = s.groups.find(g => groupSize(g) < 2);
    if (!s.groups.length) throw invalid('addGroupFirst');
    if (small) throw invalid('smallGroup', {group: small.name});

    const matches = generateMatches(s.type, s.groups, s.bestOf);
    if (matches.length > MAX_MATCHES) {
      throw invalid('tooManyMatches', {count: matches.length});
    }
    const stages = settle(withStage(t, s, {matches})).stages;
    return commitStages(c, t, 'loseDraw', stages, [
      store.deleteMatches(c.env.DB, [s.id]),
      store.insertMatches(c.env.DB, s.id, find(stages, s.id, 'Stage').matches),
    ]);
  })

  .delete('/:id/stages/:sid/matches', async c => {
    const t = await owned(c);
    const s = find(t.stages, c.req.param('sid'), 'Stage');
    return commitStages(c, t, 'loseClear', withStage(t, s, {matches: []}), [
      store.deleteMatches(c.env.DB, [s.id]),
    ]);
  })

  .put('/:id/stages/:sid/schedule', async c => {
    const t = await owned(c);
    const s = find(t.stages, c.req.param('sid'), 'Stage');
    const input = check.scheduleInput(await c.req.json());
    const slots = new Map(input.slots.map(slot => [slot.id, slot]));
    for (const {venueId} of input.slots) if (venueId) find(t.venues, venueId, 'Venue');

    const matches = s.matches.filter(m => slots.has(m.id)).map(m => ({...m, ...slots.get(m.id)}));
    return commit(c, t.id, [
      c.env.DB.prepare('UPDATE stage SET rules = ? WHERE id = ?').bind(
        JSON.stringify(input.rules),
        s.id,
      ),
      store.updateMatches(c.env.DB, s.id, matches),
    ]);
  })

  .put('/:id/matches/:mid', async c => {
    const id = c.req.param('mid');
    const input = check.matchInput(await c.req.json());
    if (input.live && Object.keys(input).length === 1) {
      const user = requireUser(c);
      if (await store.saveTaps(c.env.DB, c.req.param('id'), id, user.id, input.live)) {
        tell(c, c.req.param('id'), {type: 'taps', matchId: id, live: input.live});
        return c.json({});
      }
    }
    const t = await owned(c);
    const s = t.stages.find(stage => stage.matches.some(m => m.id === id));
    if (!s) throw notFound('Match');

    const before = find(s.matches, id, 'Match');
    const after = {...before, ...input};
    check.checkBestOf(after.bestOf, s.type);
    check.checkTimes(after.startAt, after.endAt);
    if (after.venueId) find(t.venues, after.venueId, 'Venue');
    if (input.live) {
      after.games = scoreboard(input.live, after.bestOf).games;
      after.forfeit = null;
    }
    if (after.forfeit) after.games = [];
    // A result entered directly replaces the taps, unless it says the same.
    if (after.live && !sameGames(scoreboard(after.live, after.bestOf).games, after.games)) {
      after.live = null;
    }
    if (after.forfeit) after.live = null;

    const problem = scoreError(after, s.type);
    if (problem) throw invalid(problem.code, problem.params);

    const matches = s.matches.map(m => (m === before ? after : m));
    const response = await commitStages(c, t, 'loseNext', withStage(t, s, {matches}), [], before);
    // Viewers see the winning point at once, and the rest of the tournament a moment later.
    if (input.live) tell(c, t.id, {type: 'taps', matchId: id, live: input.live});
    return response;
  });

async function assign(
  c: Context<App>,
  t: Tournament,
  s: Stage,
  groups: store.Members[],
  setup: D1PreparedStatement[] = [],
) {
  const seeds = (g: Pick<Group, 'participantIds' | 'places'>) =>
    g.places.length ? g.places.map(p => `${p.groupId} ${p.rank}`).join() : g.participantIds.join();
  const next = new Map(groups.map(g => [g.id, g]));
  const blank = {participantIds: [], places: []};
  const members = s.groups.map(g => ({...g, ...(next.get(g.id) ?? blank)}));
  if (!setup.length && members.every((g, i) => seeds(g) === seeds(s.groups[i]))) {
    return commit(c, t.id, []);
  }

  const stages = withStage(t, s, {groups: members, matches: []});
  return commitStages(c, t, 'loseMembers', stages, [
    ...setup,
    store.deleteMatches(c.env.DB, [s.id]),
    ...store.setMembers(c.env.DB, s.id, groups),
  ]);
}
