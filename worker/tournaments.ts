import {Hono} from 'hono';
import type {Context} from 'hono';

import {generateMatches} from '../shared/generate.ts';
import {advance, hasResult, scoreError} from '../shared/results.ts';
import {dealIntoGroups, qualifiers, unfinishedReason} from '../shared/standings.ts';
import type {Match, Stage, Tournament} from '../shared/types.ts';
import {requireUser} from './auth.ts';
import type {App} from './env.ts';
import {invalid, NeedsConfirmation, notFound} from './errors.ts';
import * as store from './store.ts';
import * as check from './validate.ts';

const MAX_PARTICIPANTS = 256;
const MAX_GROUPS = 64;
/** A round robin of 256 would be 32,640 matches. */
const MAX_MATCHES = 5000;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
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
  if (statements.length) await c.env.DB.batch(statements);
  return c.json(await store.loadTournament(c.env.DB, id, c.get('user')!.id));
}

/** Asks before throwing away recorded results. */
function confirmLoss(c: Context<App>, matches: Match[], reason: string) {
  const count = matches.filter(hasResult).length;
  if (count && c.req.query('force') !== '1') {
    throw new NeedsConfirmation(`${reason} deletes ${plural(count, 'recorded result')}.`);
  }
}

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

  .put('/:id', async c => {
    const t = await owned(c);
    const input = check.tournamentInput(await c.req.json());
    for (const s of input.stages) if (s.id) find(t.stages, s.id, 'Stage');
    const ids = input.stages.map(s => s.id).filter(Boolean);
    if (new Set(ids).size !== ids.length) throw invalid('A stage is listed twice.');

    const removed = t.stages.filter(s => !ids.includes(s.id));
    const retyped = t.stages.filter(s =>
      input.stages.some(i => i.id === s.id && i.type !== s.type),
    );
    confirmLoss(
      c,
      [...removed, ...retyped].flatMap(s => s.matches),
      'This change',
    );
    return commit(c, t.id, [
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
    return c.json({});
  })

  .put('/:id/sharing', async c => {
    const t = await owned(c);
    const isPublic = (await body(c))['isPublic'] === true;
    return commit(c, t.id, [
      c.env.DB.prepare('UPDATE tournament SET is_public = ? WHERE id = ?').bind(+isPublic, t.id),
    ]);
  })

  .post('/:id/participants', async c => {
    const t = await owned(c);
    const names = check
      .list((await body(c))['names'], 'Participants', MAX_PARTICIPANTS)
      .map(n => check.text(n, 'Name', 100));
    if (!names.length) throw invalid('Enter at least one name.');
    if (t.participants.length + names.length > MAX_PARTICIPANTS) {
      throw invalid(`A tournament can have ${MAX_PARTICIPANTS} participants at most.`);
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
    // Their stages have to be drawn again without them.
    const affected = t.stages.filter(s => s.groups.some(g => g.participantIds.includes(p.id)));
    confirmLoss(
      c,
      affected.flatMap(s => s.matches),
      `Removing ${p.name}`,
    );
    return commit(c, t.id, [
      store.deleteMatches(
        c.env.DB,
        affected.map(s => s.id),
      ),
      c.env.DB.prepare('DELETE FROM participant WHERE id = ?').bind(p.id),
    ]);
  })

  .post('/:id/venues', async c => {
    const t = await owned(c);
    if (t.venues.length >= 100) throw invalid('A tournament can have 100 venues at most.');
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
    if (s.groups.length >= MAX_GROUPS)
      throw invalid(`A stage can have ${MAX_GROUPS} groups at most.`);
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
    const g = find(find(t.stages, c.req.param('sid'), 'Stage').groups, c.req.param('gid'), 'Group');
    const stage = find(t.stages, c.req.param('sid'), 'Stage');
    confirmLoss(
      c,
      stage.matches.filter(m => m.groupId === g.id),
      `Removing group ${g.name}`,
    );
    return commit(c, t.id, [c.env.DB.prepare('DELETE FROM pool WHERE id = ?').bind(g.id)]);
  })

  /** Sets who is in which group, and their seeding. */
  .put('/:id/stages/:sid/members', async c => {
    const t = await owned(c);
    const s = find(t.stages, c.req.param('sid'), 'Stage');
    const known = new Set(t.participants.map(p => p.id));
    const groups = check.list((await body(c))['groups'], 'Groups', MAX_GROUPS).map(v => {
      const g = check.object(v, 'Group');
      return {
        id: find(s.groups, g['id'] as string, 'Group').id,
        participantIds: check.list(
          g['participantIds'],
          'Participants',
          MAX_PARTICIPANTS,
        ) as string[],
      };
    });
    const all = groups.flatMap(g => g.participantIds);
    if (!all.every(id => known.has(id))) throw notFound('Participant');
    if (new Set(all).size !== all.length) throw invalid('A participant is in two groups.');
    return assign(c, t, s, groups);
  })

  /** Deals everyone who should play this stage into its groups. */
  .post('/:id/stages/:sid/fill', async c => {
    const t = await owned(c);
    const s = find(t.stages, c.req.param('sid'), 'Stage');
    const previous = t.stages[t.stages.indexOf(s) - 1];
    const reason = previous && unfinishedReason(previous);
    if (reason) throw invalid(reason);

    const ids = previous ? qualifiers(previous) : t.participants.map(p => p.id);
    if (!ids.length) throw invalid('Add participants to the tournament first.');

    const setup: D1PreparedStatement[] = [];
    let groupIds = s.groups.map(g => g.id);
    if (!groupIds.length) {
      groupIds = [crypto.randomUUID()];
      setup.push(store.insertGroup(c.env.DB, s, groupIds[0]));
    }
    const dealt = dealIntoGroups(ids, groupIds.length);
    return assign(
      c,
      t,
      s,
      groupIds.map((id, i) => ({id, participantIds: dealt[i]})),
      setup,
    );
  })

  .post('/:id/stages/:sid/matches', async c => {
    const t = await owned(c);
    const s = find(t.stages, c.req.param('sid'), 'Stage');
    const small = s.groups.find(g => g.participantIds.length < 2);
    if (!s.groups.length) throw invalid('Add a group with participants first.');
    if (small) throw invalid(`Group ${small.name} needs at least two participants.`);

    const matches = generateMatches(s.type, s.groups, s.bestOf);
    if (matches.length > MAX_MATCHES) {
      throw invalid(
        `That makes ${matches.length} matches. Split the participants into more groups.`,
      );
    }
    confirmLoss(c, s.matches, 'Drawing the matches again');
    return commit(c, t.id, [
      store.deleteMatches(c.env.DB, [s.id]),
      store.insertMatches(c.env.DB, s.id, matches),
    ]);
  })

  .delete('/:id/stages/:sid/matches', async c => {
    const t = await owned(c);
    const s = find(t.stages, c.req.param('sid'), 'Stage');
    confirmLoss(c, s.matches, 'Clearing the matches');
    return commit(c, t.id, [store.deleteMatches(c.env.DB, [s.id])]);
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
    const t = await owned(c);
    const id = c.req.param('mid');
    const s = t.stages.find(stage => stage.matches.some(m => m.id === id));
    if (!s) throw notFound('Match');

    const before = find(s.matches, id, 'Match');
    const after = {...before, ...check.matchInput(await c.req.json())};
    check.checkBestOf(after.bestOf, s.type);
    check.checkTimes(after.startAt, after.endAt);
    if (after.venueId) find(t.venues, after.venueId, 'Venue');
    if (after.forfeit) after.games = [];
    const problem = scoreError(after, s.type);
    if (problem) throw invalid(problem);

    const {matches, dropped} = advance(
      s.matches.map(m => (m === before ? after : m)),
      s.type,
    );
    confirmLoss(c, dropped, 'This changes who plays the next matches and');
    return commit(c, t.id, [
      store.updateMatches(
        c.env.DB,
        s.id,
        matches.filter((m, i) => m !== s.matches[i]),
      ),
    ]);
  });

async function assign(
  c: Context<App>,
  t: Tournament,
  s: Stage,
  groups: {id: string; participantIds: string[]}[],
  setup: D1PreparedStatement[] = [],
) {
  const next = new Map(groups.map(g => [g.id, g.participantIds.join()]));
  const unchanged =
    !setup.length && s.groups.every(g => (next.get(g.id) ?? '') === g.participantIds.join());
  if (unchanged) return commit(c, t.id, []);

  confirmLoss(c, s.matches, 'Changing the groups');
  return commit(c, t.id, [
    ...setup,
    store.deleteMatches(c.env.DB, [s.id]),
    ...store.setMembers(c.env.DB, s.id, groups),
  ]);
}
