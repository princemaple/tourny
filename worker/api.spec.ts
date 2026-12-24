import {applyD1Migrations} from 'cloudflare:test';
import {env, exports} from 'cloudflare:workers';
import {beforeAll, describe, expect, it, vi} from 'vitest';

import {outcome} from '../shared/results.ts';
import type {Match, Tournament, TournamentInput} from '../shared/types.ts';

const HOST = 'https://tourny.test';

beforeAll(async () => {
  const {DB, MIGRATIONS} = env as unknown as {
    DB: D1Database;
    MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
  };
  await applyD1Migrations(DB, MIGRATIONS);
});

class Client {
  cookie = '';

  async raw(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await exports.default.fetch(`${HOST}/api${path}`, {
      method,
      redirect: 'manual',
      headers: {cookie: this.cookie, 'content-type': 'application/json', ...headers},
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    return res;
  }

  async ok<T = Tournament>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.raw(method, path, body);
    const json = await res.json();
    expect(res.status, JSON.stringify(json)).toBe(200);
    return json as T;
  }

  async fails(status: number, method: string, path: string, body?: unknown) {
    const res = await this.raw(method, path, body);
    const json = (await res.json()) as {error: string; confirm?: boolean};
    expect(res.status, JSON.stringify(json)).toBe(status);
    return json;
  }

  async signIn(email: string) {
    const {devLink} = await this.ok<{devLink: string}>('POST', '/auth/email', {email});
    await this.ok('POST', '/auth/verify', {token: devLink.split('#')[1]});
    return this;
  }
}

const signedIn = (email = `${crypto.randomUUID()}@example.com`) => new Client().signIn(email);

const input: TournamentInput = {
  name: 'Spring Cup',
  description: '',
  startOn: '2026-10-03',
  endOn: null,
  meta: {Fee: '$20'},
  stages: [
    {name: 'Groups', type: 'round_robin', bestOf: 1, winnerCount: 2},
    {name: 'Finals', type: 'upper_lower', bestOf: 3, winnerCount: 1},
  ],
};

async function setUp(players = 8) {
  const c = await signedIn();
  let t = await c.ok('POST', '/tournaments', input);
  const base = `/tournaments/${t.id}`;
  const names = Array.from({length: players}, (_, i) => `Team ${i + 1}`);
  t = await c.ok('POST', `${base}/participants`, {names});
  return {c, t, base};
}

const winLeft = (m: Match) =>
  Array.from({length: Math.floor(m.bestOf / 2) + 1}, () => ({left: 11, right: 5}));

async function playStage(c: Client, t: Tournament, index: number) {
  for (;;) {
    const s = t.stages[index];
    const next = s.matches.find(m => outcome(m, s.type).state === 'ready');
    if (!next) return t;
    t = await c.ok('PUT', `/tournaments/${t.id}/matches/${next.id}`, {games: winLeft(next)});
  }
}

describe('sign-in', () => {
  it('works once per link, and signs out', async () => {
    const c = new Client();
    const {devLink} = await c.ok<{devLink: string}>('POST', '/auth/email', {
      email: ' A@Example.com ',
    });
    const token = devLink.split('#')[1];
    await c.ok('POST', '/auth/verify', {token});
    expect(c.cookie).toMatch(/^__Host-session=/);
    expect(await c.ok('GET', '/auth/session')).toMatchObject({user: {email: 'a@example.com'}});
    await new Client().fails(400, 'POST', '/auth/verify', {token});

    const old = c.cookie;
    await c.ok('POST', '/auth/logout');
    c.cookie = old;
    expect(await c.ok('GET', '/auth/session')).toMatchObject({user: null});
  });

  it('limits links per address and rejects bad ones', async () => {
    const c = new Client();
    for (let i = 0; i < 5; i++) await c.ok('POST', '/auth/email', {email: 'many@example.com'});
    await c.fails(429, 'POST', '/auth/email', {email: 'many@example.com'});
    await c.fails(400, 'POST', '/auth/email', {email: 'not-an-address'});
  });

  it('refuses writes from other sites', async () => {
    const c = await signedIn();
    const from = (origin: string) => c.raw('POST', '/tournaments', input, {origin});
    expect((await from('https://evil.test')).status).toBe(403);
    expect((await from('null')).status).toBe(403);
    expect((await from(HOST)).status).toBe(200);
  });

  it('does not start GitHub sign-in when it is not configured', async () => {
    const res = await new Client().raw('GET', '/auth/github');
    expect(res.headers.get('location')).toBe('/login?error=github');
  });
});

describe('access', () => {
  it('keeps tournaments private until shared, and read-only for others', async () => {
    const {c, t, base} = await setUp(2);
    const guest = new Client();
    const stranger = await signedIn();
    await guest.fails(404, 'GET', base);
    await stranger.fails(404, 'GET', base);
    await guest.fails(401, 'GET', '/tournaments');

    await c.ok('PUT', `${base}/sharing`, {isPublic: true});
    expect(await guest.ok('GET', base)).toMatchObject({name: t.name, isOwner: false});
    await stranger.fails(404, 'PUT', base, input);
    await stranger.fails(404, 'DELETE', base);
    await stranger.fails(404, 'POST', `${base}/venues`, {name: 'Mine now'});
    await guest.fails(401, 'DELETE', base);
    expect(await stranger.ok<unknown[]>('GET', '/tournaments')).toEqual([]);
  });

  it("can't reach into another tournament", async () => {
    const a = await setUp(4);
    const b = await setUp(4);
    const [stage] = a.t.stages;
    await b.c.fails(404, 'POST', `${b.base}/stages/${stage.id}/fill`);
    await b.c.fails(404, 'PUT', b.base, {...input, stages: [{...input.stages[0], id: stage.id}]});
    await b.c.fails(404, 'DELETE', `${b.base}/participants/${a.t.participants[0].id}`);
  });
});

describe('tournament', () => {
  it('validates input', async () => {
    const c = await signedIn();
    const bad = async (change: object) =>
      (await c.fails(400, 'POST', '/tournaments', {...input, ...change})).error;
    expect(await bad({name: ' '})).toMatch(/Name is required/);
    expect(await bad({stages: []})).toMatch(/at least one stage/);
    expect(await bad({startOn: '2026-02-31'})).toMatch(/Start date/);
    expect(await bad({endOn: '2026-01-01'})).toMatch(/before the start/);
    expect(await bad({stages: [{...input.stages[1], bestOf: 2}]})).toMatch(/odd/);
    expect((await c.raw('POST', '/tournaments')).status).toBe(400);
  });

  it('runs from groups through a double-elimination final', async () => {
    let {c, t, base} = await setUp(8);
    const [groups, finals] = t.stages.map(s => `${base}/stages/${s.id}`);
    await c.ok('POST', `${groups}/groups`);
    await c.ok('POST', `${groups}/groups`);
    t = await c.ok('POST', `${groups}/fill`);
    expect(t.stages[0].groups.map(g => [g.name, g.winnerCount, g.participantIds.length])).toEqual([
      ['A', 2, 4],
      ['B', 2, 4],
    ]);
    t = await c.ok('POST', `${groups}/matches`);
    expect(t.stages[0].matches).toHaveLength(12);

    t = await playStage(c, t, 0);
    await c.ok('POST', `${finals}/fill`);
    t = await c.ok('POST', `${finals}/matches`);
    expect(t.stages[1].groups[0].participantIds).toHaveLength(4);
    expect(t.stages[1].matches).toHaveLength(7);

    t = await playStage(c, t, 1);
    expect(t.stages[1].matches.at(-1)).toMatchObject({ifNeeded: true, left: null});
    const [summary] = await c.ok<any[]>('GET', '/tournaments');
    expect(summary).toMatchObject({participantCount: 8, matchCount: 18, playedCount: 18});
  });

  it('draws and schedules the finals before the groups are played', async () => {
    let {c, t, base} = await setUp(8);
    const [groups, finals] = t.stages.map(s => `${base}/stages/${s.id}`);
    expect((await c.fails(400, 'POST', `${finals}/fill`)).error).toMatch(/Add groups to Groups/);
    for (let i = 0; i < 2; i++) await c.ok('POST', `${groups}/groups`);
    await c.ok('POST', `${groups}/fill`);
    await c.ok('POST', `${groups}/matches`);
    t = await c.ok('POST', `${finals}/fill`);
    const [a, b] = t.stages[0].groups;
    expect(t.stages[1].groups[0]).toMatchObject({
      participantIds: [],
      places: [a, b, a, b].map((g, i) => ({groupId: g.id, rank: i < 2 ? 1 : 2})),
    });
    t = await c.ok('POST', `${finals}/matches`);
    expect(t.stages[1].matches).toHaveLength(7);
    const first = () => t.stages[1].matches[0];
    expect(first()).toMatchObject({left: null, leftFeed: {groupId: a.id, rank: 1}});
    await c.fails(400, 'PUT', `${base}/matches/${first().id}`, {forfeit: 'left'});
    const time = {startAt: '2026-10-04T09:00', endAt: '2026-10-04T10:00'};
    await c.ok('PUT', `${base}/matches/${first().id}`, time);

    // Names arrive with the results, and the times stay.
    t = await playStage(c, t, 0);
    expect(t.stages[1].groups[0].participantIds).toHaveLength(4);
    expect(first()).toMatchObject({...time, left: expect.any(String), right: expect.any(String)});
    t = await playStage(c, t, 1);
    expect(first().games).toHaveLength(2);

    // A correction that changes who goes through asks first, then reaches the finals.
    const winner = first().left!;
    const decisive = t.stages[0].matches.filter(m => [m.left, m.right].includes(winner));
    const lose = (m: Match) => ({forfeit: m.left === winner ? 'left' : 'right'});
    let asked = 0;
    for (const m of decisive) {
      const res = await c.raw('PUT', `${base}/matches/${m.id}`, lose(m));
      asked += +(res.status === 409);
      t = await c.ok('PUT', `${base}/matches/${m.id}?force=1`, lose(m));
    }
    expect(asked).toBeGreaterThan(0);
    expect(first()).toMatchObject({...time, games: []});
    expect(t.stages[1].groups[0].participantIds).not.toContain(winner);

    // Taking a group away leaves its places open, but keeps the draw.
    t = await c.ok('DELETE', `${groups}/groups/${a.id}?force=1`);
    expect(t.stages[1].matches).toHaveLength(7);
    expect(first()).toMatchObject({...time, left: null});
  });

  it('checks places when groups are arranged by hand', async () => {
    let {c, t, base} = await setUp(4);
    const [first, second] = t.stages.map(s => `${base}/stages/${s.id}`);
    await c.ok('POST', `${first}/fill`);
    t = await c.ok('POST', `${second}/fill`);
    const [from] = t.stages[0].groups;
    const [to] = t.stages[1].groups;
    const put = (places: unknown, participantIds: string[] = []) =>
      [`${second}/members`, {groups: [{id: to.id, participantIds, places}]}] as const;
    const swapped = [2, 1].map(rank => ({groupId: from.id, rank}));
    t = await c.ok('PUT', ...put(swapped));
    expect(t.stages[1].groups[0].places).toEqual(swapped);
    await c.fails(400, 'PUT', ...put([swapped[0], swapped[0]]));
    await c.fails(400, 'PUT', ...put([{groupId: from.id, rank: 0}]));
    await c.fails(404, 'PUT', ...put([{groupId: to.id, rank: 1}]));
    await c.fails(400, 'PUT', ...put(swapped, [t.participants[0].id]));
  });

  it('asks before deleting results, and does it when forced', async () => {
    let {c, t, base} = await setUp(4);
    const stage = `${base}/stages/${t.stages[0].id}`;
    await c.ok('POST', `${stage}/fill`);
    t = await c.ok('POST', `${stage}/matches`);
    const [m] = t.stages[0].matches;
    await c.ok('PUT', `${base}/matches/${m.id}`, {games: [{left: 1, right: 0}]});

    const p = t.participants[0].id;
    for (const [method, path, body] of [
      ['POST', `${stage}/matches`],
      ['DELETE', `${stage}/matches`],
      ['DELETE', `${base}/participants/${p}`],
      ['DELETE', `${stage}/groups/${t.stages[0].groups[0].id}`],
      [
        'PUT',
        base,
        {...input, stages: [{...input.stages[0], type: 'elimination', id: t.stages[0].id}]},
      ],
      ['PUT', base, {...input, stages: [input.stages[1]]}],
    ] as const) {
      expect(await c.fails(409, method, path, body)).toMatchObject({
        confirm: true,
        error: expect.stringContaining('1 recorded result.'),
      });
    }
    t = await c.ok('DELETE', `${base}/participants/${p}?force=1`);
    expect(t.participants).toHaveLength(3);
    expect(t.stages[0].matches).toEqual([]);
    expect(t.stages[0].groups[0].participantIds).toHaveLength(3);
  });

  it('re-seeds the bracket when a result is corrected', async () => {
    const c = await signedIn();
    let t = await c.ok('POST', '/tournaments', {
      ...input,
      stages: [{name: 'Cup', type: 'elimination', bestOf: 1, winnerCount: 1}],
    });
    const base = `/tournaments/${t.id}`;
    await c.ok('POST', `${base}/participants`, {names: ['A', 'B', 'C', 'D']});
    await c.ok('POST', `${base}/stages/${t.stages[0].id}/fill`);
    t = await c.ok('POST', `${base}/stages/${t.stages[0].id}/matches`);
    const [semi] = t.stages[0].matches;
    const url = `${base}/matches/${semi.id}`;
    await c.fails(400, 'PUT', `${base}/matches/${t.stages[0].matches[2].id}`, {forfeit: 'left'});
    await c.fails(400, 'PUT', url, {games: [{left: 1, right: 1}]});
    t = await playStage(c, t, 0);
    expect(t.stages[0].matches[2]).toMatchObject({left: semi.left, games: [{left: 11, right: 5}]});

    await c.fails(409, 'PUT', url, {forfeit: 'left'});
    t = await c.ok('PUT', `${url}?force=1`, {forfeit: 'left'});
    expect(t.stages[0].matches[2]).toMatchObject({left: semi.right, games: []});
    // Moving a match without touching its score never affects the bracket.
    t = await c.ok('PUT', url, {startAt: '2026-10-03T09:00', endAt: '2026-10-03T10:00'});
    expect(t.stages[0].matches[0]).toMatchObject({startAt: '2026-10-03T09:00', forfeit: 'left'});
  });

  it('scores a match point by point', async () => {
    const c = await signedIn();
    let t = await c.ok('POST', '/tournaments', {
      ...input,
      stages: [{name: 'Cup', type: 'elimination', bestOf: 3, winnerCount: 1}],
    });
    const base = `/tournaments/${t.id}`;
    await c.ok('POST', `${base}/participants`, {names: ['A', 'B', 'C', 'D']});
    await c.ok('POST', `${base}/stages/${t.stages[0].id}/fill`);
    t = await c.ok('POST', `${base}/stages/${t.stages[0].id}/matches`);
    const [semi, , final] = t.stages[0].matches;
    const url = `${base}/matches/${semi.id}`;
    const live = (log: string, change = {}) => ({
      live: {
        sport: 'badminton',
        first: 'left',
        to: 15,
        max: 21,

        noAd: false,
        superTiebreak: false,
        periods: 4,
        log,
        ...change,
      },
    });
    const match = async (n = 0) => (await c.ok('GET', base)).stages[0].matches[n];
    const L = (n: number) => '1'.repeat(n);

    // Within a game only the taps are saved.
    expect(await c.ok('PUT', url, live(L(14)))).toEqual({});
    expect(await match()).toMatchObject({games: [], live: {log: L(14)}});
    t = await c.ok('PUT', url, live(L(15)));
    expect(t.stages[0].matches[0].games).toEqual([{left: 15, right: 0}]);
    t = await c.ok('PUT', url, live(L(30)));
    expect((await match(2)).left).toBe(semi.left);

    // Colours are saved with the taps.
    const colors = {left: 'light', right: 'dark'};
    expect(await c.ok('PUT', url, live(L(30), {colors}))).toEqual({});
    expect((await match()).live!.colors).toEqual(colors);

    // So is the timer.
    const clock = {length: 600, overtime: 300, left: 9500, since: 1_800_000_000_000, before: 0};
    expect(await c.ok('PUT', url, live(L(30), {clock}))).toEqual({});
    expect((await match()).live!.clock).toEqual(clock);
    const {now} = (await new Client().ok('GET', '/time')) as any;
    expect(Math.abs(now - Date.now())).toBeLessThan(5000);

    // Taking back the winning point asks first once the next match has started.
    const other = t.stages[0].matches[1];
    await c.ok('PUT', `${base}/matches/${other.id}`, {forfeit: 'right'});
    expect(await c.ok('PUT', `${base}/matches/${final.id}`, live('1'))).toEqual({});
    await c.fails(409, 'PUT', url, live(L(29)));
    await c.ok('PUT', `${url}?force=1`, live(L(29)));
    expect(await match(2)).toMatchObject({left: null, live: null});

    // Moving the match keeps the taps. Entering a different result by hand replaces them.
    await c.ok('PUT', url, {startAt: '2026-10-03T09:00', games: [{left: 15, right: 0}]});
    expect((await match()).live).not.toBeNull();
    await c.ok('PUT', url, {games: [{left: 15, right: 12}]});
    expect(await match()).toMatchObject({live: null, games: [{left: 15, right: 12}]});

    await c.fails(400, 'PUT', `${base}/matches/${final.id}`, live('1'));
    await c.fails(400, 'PUT', url, live('9'));
    await c.fails(400, 'PUT', url, live('', {sport: 'curling'}));
    await c.fails(400, 'PUT', url, live('', {max: 14}));
    await c.fails(400, 'PUT', url, live('', {colors: {left: 'light', right: 'plaid'}}));
    await c.fails(400, 'PUT', url, live('', {colors: {left: 'light'}}));
    await c.fails(400, 'PUT', url, live('', {clock: {...clock, left: -1}}));
    await c.fails(400, 'PUT', url, live('', {clock: {...clock, since: 'now'}}));
    await (await signedIn()).fails(404, 'PUT', url, live('1'));
    await new Client().fails(401, 'PUT', url, live('1'));
  });

  it('sends live scores to those who may watch', async () => {
    let {c, t, base} = await setUp(2);
    const stage = `${base}/stages/${t.stages[0].id}`;
    await c.ok('POST', `${stage}/fill`);
    t = await c.ok('POST', `${stage}/matches`);
    const [m] = t.stages[0].matches;
    const guest = new Client();
    const upgrade = {upgrade: 'websocket'};
    expect((await guest.raw('GET', `${base}/live`)).status).toBe(426);
    expect((await guest.raw('GET', `${base}/live`, undefined, upgrade)).status).toBe(404);

    await c.ok('PUT', `${base}/sharing`, {isPublic: true});
    const res = await guest.raw('GET', `${base}/live`, undefined, upgrade);
    expect(res.status).toBe(101);
    const socket = res.webSocket!;
    socket.accept();
    const received: any[] = [];
    let closed = false;
    socket.addEventListener('message', e => void received.push(JSON.parse(e.data as string)));
    socket.addEventListener('close', () => void (closed = true));

    const live = {
      sport: 'other',
      first: 'left',
      to: 2,
      max: 2,
      noAd: false,
      superTiebreak: false,
      periods: 4,
    };
    const put = (log: string) => c.ok('PUT', `${base}/matches/${m.id}`, {live: {...live, log}});
    await put('1');
    await vi.waitFor(() => expect(received).toHaveLength(1));
    expect(received[0]).toEqual({type: 'taps', matchId: m.id, live: {...live, log: '1'}});
    await put('11');
    await vi.waitFor(() => expect(received).toHaveLength(3));
    expect(received.map(r => r.type).sort()).toEqual(['changed', 'taps', 'taps']);

    await c.ok('PUT', `${base}/sharing`, {isPublic: false});
    await vi.waitFor(() => expect(closed).toBe(true));
  });

  it('stores groups, order, venues and schedules', async () => {
    let {c, t, base} = await setUp(4);
    const [sid] = t.stages.map(s => s.id);
    const ids = t.participants.map(p => p.id);
    t = await c.ok('PUT', `${base}/participants/order`, {ids: ids.toReversed()});
    expect(t.participants.map(p => p.id)).toEqual(ids.toReversed());

    await c.ok('POST', `${base}/stages/${sid}/groups`);
    t = await c.ok('POST', `${base}/stages/${sid}/groups`);
    const [a, b] = t.stages[0].groups;
    const members = (x: string[], y: string[]) => ({
      groups: [
        {id: a.id, participantIds: x},
        {id: b.id, participantIds: y},
      ],
    });
    t = await c.ok(
      'PUT',
      `${base}/stages/${sid}/members`,
      members([ids[2], ids[0]], [ids[1], ids[3]]),
    );
    expect(t.stages[0].groups[0].participantIds).toEqual([ids[2], ids[0]]);
    await c.fails(400, 'PUT', `${base}/stages/${sid}/members`, members([ids[0]], [ids[0]]));

    t = await c.ok('POST', `${base}/venues`, {name: 'Court 1'});
    const venueId = t.venues[0].id;
    t = await c.ok('POST', `${base}/stages/${sid}/matches`);
    const [m] = t.stages[0].matches;
    const slot = {id: m.id, startAt: '2026-10-03T09:00', endAt: '2026-10-03T09:30', venueId};
    const rules = [
      {
        type: 'include',
        venueIds: [venueId],
        startOn: '2026-10-03',
        startAt: '09:00',
        endAt: null,
        duration: 30,
        gap: 0,
        repeatDays: null,
        endOn: null,
      },
    ];
    t = await c.ok('PUT', `${base}/stages/${sid}/schedule`, {rules, slots: [slot]});
    expect(t.stages[0].matches[0]).toMatchObject(slot);
    expect(t.stages[0].rules).toEqual(rules);
    await c.fails(400, 'PUT', `${base}/stages/${sid}/schedule`, {
      rules,
      slots: [{...slot, startAt: '25:00'}],
    });

    t = await c.ok('DELETE', `${base}/venues/${venueId}`);
    expect(t.stages[0].matches[0].venueId).toBeNull();
  });

  it('handles the largest tournament and deletes everything with it', async () => {
    const {c, t, base} = await setUp(256);
    const stage = `${base}/stages/${t.stages[1].id}`;
    const group = `${base}/stages/${t.stages[0].id}`;
    await c.fails(400, 'POST', `${base}/participants`, {names: ['One too many']});
    for (let i = 0; i < 16; i++) await c.ok('POST', `${group}/groups`);
    await c.ok('POST', `${group}/fill`);
    const big = await c.ok('POST', `${group}/matches`);
    expect(big.stages[0].matches).toHaveLength(16 * 120);
    expect((await c.fails(400, 'POST', `${stage}/matches`)).error).toMatch(/Add a group/);

    await c.ok('DELETE', base);
    await c.fails(404, 'GET', base);
    const {DB} = env as unknown as {DB: D1Database};
    for (const table of ['stage', 'participant']) {
      const left = await DB.prepare(`SELECT count(*) AS n FROM ${table} WHERE tournament_id = ?`)
        .bind(t.id)
        .first('n');
      expect(left).toBe(0);
    }
  });
});
