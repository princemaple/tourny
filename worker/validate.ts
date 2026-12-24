import {LOG, SPORTS, TEAM_COLORS} from '../shared/scoring.ts';
import type {
  Clock,
  Game,
  Live,
  MatchInput,
  Place,
  ScheduleInput,
  ScheduleRule,
  Side,
  Sport,
  TeamColors,
  StageInput,
  StageType,
  TournamentInput,
} from '../shared/types.ts';
import {invalid} from './errors.ts';

type Json = Record<string, unknown>;

const STAGE_TYPES: StageType[] = ['round_robin', 'elimination', 'upper_lower'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export function object(v: unknown, label = 'Request'): Json {
  if (typeof v !== 'object' || v === null || Array.isArray(v))
    throw invalid('invalidValue', {label});
  return v as Json;
}

export function list(v: unknown, label: string, max: number): unknown[] {
  if (!Array.isArray(v)) throw invalid('invalidValue', {label});
  if (v.length > max) throw invalid('tooMany', {label, max});
  return v;
}

export function text(v: unknown, label: string, max: number, required = true): string {
  const s = typeof v === 'string' ? v.trim() : v == null && !required ? '' : null;
  if (s === null) throw invalid('invalidValue', {label});
  if (required && !s) throw invalid('required', {label});
  if (s.length > max) throw invalid('tooLong', {label, max});
  return s;
}

export function int(v: unknown, label: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    throw invalid('range', {label, min, max});
  }
  return v;
}

export const places = (v: unknown, max: number): Place[] =>
  list(v ?? [], 'Places', max).map(item => {
    const p = object(item, 'Place');
    return {groupId: text(p['groupId'], 'Group', 50), rank: int(p['rank'], 'Place', 1, max)};
  });

const optional = <T>(v: unknown, parse: (v: unknown) => T): T | null =>
  v === null || v === undefined || v === '' ? null : parse(v);

function pattern(v: unknown, label: string, regex: RegExp): string {
  if (typeof v !== 'string' || !regex.test(v)) throw invalid('invalidValue', {label});
  // Rejects impossible values such as 2026-02-31, which Date would silently roll over.
  const full = regex === DATE ? `${v}T00:00` : regex === TIME ? `2000-01-01T${v}` : v;
  const ms = Date.parse(`${full}Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 16) !== full) {
    throw invalid('invalidValue', {label});
  }
  return v;
}
const date = (v: unknown, label: string) => pattern(v, label, DATE);
const time = (v: unknown, label: string) => pattern(v, label, TIME);
const dateTime = (v: unknown, label: string) => pattern(v, label, DATE_TIME);

const bestOf = (v: unknown) => int(v, 'Best of', 1, 99);

export function checkBestOf(n: number, type: StageType) {
  if (type !== 'round_robin' && n % 2 === 0) {
    throw invalid('oddBestOf');
  }
}

function stageInput(v: unknown): StageInput {
  const s = object(v, 'Stage');
  if (!STAGE_TYPES.includes(s['type'] as StageType))
    throw invalid('invalidValue', {label: 'Stage type'});
  const stage: StageInput = {
    name: text(s['name'], 'Stage name', 100),
    type: s['type'] as StageType,
    bestOf: bestOf(s['bestOf']),
    winnerCount: int(s['winnerCount'], 'Number going through', 1, 256),
  };
  checkBestOf(stage.bestOf, stage.type);
  if (s['id'] !== undefined) stage.id = text(s['id'], 'Stage id', 50);
  return stage;
}

export function tournamentInput(v: unknown): TournamentInput {
  const t = object(v);
  const meta = Object.entries(object(t['meta'] ?? {}, 'Extra info')).map(([k, value]) => [
    text(k, 'Extra info label', 100),
    text(value, 'Extra info value', 1000),
  ]);
  if (meta.length > 50) throw invalid('tooMany', {label: 'Extra info', max: 50});

  const input: TournamentInput = {
    name: text(t['name'], 'Name', 200),
    description: text(t['description'], 'Description', 10_000, false),
    startOn: optional(t['startOn'], d => date(d, 'Start date')),
    endOn: optional(t['endOn'], d => date(d, 'End date')),
    meta: Object.fromEntries(meta),
    stages: list(t['stages'], 'Stages', 20).map(stageInput),
  };
  if (!input.stages.length) throw invalid('addStage');
  if (input.startOn && input.endOn && input.endOn < input.startOn) {
    throw invalid('endBeforeStart');
  }
  return input;
}

function game(v: unknown): Game {
  const g = object(v, 'Game');
  return {left: int(g['left'], 'Score', 0, 99_999), right: int(g['right'], 'Score', 0, 99_999)};
}

function teamColors(v: unknown): TeamColors {
  const {left, right} = object(v, 'Team colours') as TeamColors;
  if (![left, right].every(c => TEAM_COLORS.includes(c))) {
    throw invalid('invalidValue', {label: 'Team colours'});
  }
  return {left, right};
}

function clock(v: unknown): Clock {
  const c = object(v, 'Timer');
  const ms = (n: unknown) => int(n, 'Timer', 0, 6_000_000);
  return {
    length: int(c['length'], 'Timer', 1, 5999),
    overtime: int(c['overtime'], 'Timer', 1, 5999),
    left: ms(c['left']),
    since: optional(c['since'], n => int(n, 'Timer', 0, Number.MAX_SAFE_INTEGER)),
    before: optional(c['before'], ms),
  };
}

function live(v: unknown): Live {
  const l = object(v, 'Scoring');
  const sport = l['sport'] as Sport;
  const first = l['first'] as Side;
  const log = l['log'];
  const wrong = (label: string) => invalid('invalidValue', {label});
  if (!SPORTS.includes(sport)) throw wrong('Sport');
  if (first !== 'left' && first !== 'right') throw wrong('First server');
  if (typeof log !== 'string' || !LOG.test(log)) throw wrong('Scoring');
  const to = int(l['to'], 'Points to win', 1, 999);
  const max = optional(l['max'], n => int(n, 'Maximum points', 1, 999));
  if (max !== null && max < to) throw invalid('maxBelowTarget');
  const periods = int(l['periods'], 'Periods', 2, 4);
  if (periods % 2) throw wrong('Periods');
  const colors = l['colors'] === undefined ? undefined : teamColors(l['colors']);
  return {
    sport,
    first,
    to,
    max,
    noAd: l['noAd'] === true,
    superTiebreak: l['superTiebreak'] === true,
    periods,
    ...(colors && {colors}),
    ...(l['clock'] !== undefined && {clock: clock(l['clock'])}),
    log,
  };
}

export function matchInput(v: unknown): MatchInput {
  const m = object(v);
  const input: MatchInput = {};
  if ('games' in m) input.games = list(m['games'], 'Games', 99).map(game);
  if ('forfeit' in m) {
    if (![null, 'left', 'right'].includes(m['forfeit'] as string)) {
      throw invalid('invalidValue', {label: 'Forfeit'});
    }
    input.forfeit = m['forfeit'] as MatchInput['forfeit'];
  }
  if ('live' in m) input.live = optional(m['live'], live);
  if ('bestOf' in m) input.bestOf = bestOf(m['bestOf']);
  if ('startAt' in m) input.startAt = optional(m['startAt'], d => dateTime(d, 'Start time'));
  if ('endAt' in m) input.endAt = optional(m['endAt'], d => dateTime(d, 'End time'));
  if ('venueId' in m) input.venueId = optional(m['venueId'], id => text(id, 'Venue', 50));
  return input;
}

export function checkTimes(startAt: string | null, endAt: string | null) {
  if (endAt && !startAt) throw invalid('needStart');
  if (startAt && endAt && endAt <= startAt) throw invalid('endsBeforeStart');
}

function rule(v: unknown): ScheduleRule {
  const r = object(v, 'Rule');
  if (r['type'] === 'exclude') {
    return {
      type: 'exclude',
      startOn: date(r['startOn'], 'First day off'),
      endOn: date(r['endOn'], 'Last day off'),
    };
  }
  if (r['type'] !== 'include') throw invalid('invalidValue', {label: 'Rule'});
  return {
    type: 'include',
    venueIds: list(r['venueIds'], 'Venues', 100).map(id => text(id, 'Venue', 50)),
    startOn: date(r['startOn'], 'Date'),
    startAt: time(r['startAt'], 'First match'),
    endAt: optional(r['endAt'], t => time(t, 'Finish by')),
    duration: optional(r['duration'], n => int(n, 'Match length', 1, 1440)),
    gap: optional(r['gap'], n => int(n, 'Break', 0, 1440)),
    repeatDays: optional(r['repeatDays'], n => int(n, 'Repeat', 1, 365)),
    endOn: optional(r['endOn'], d => date(d, 'Last day')),
  };
}

export function scheduleInput(v: unknown): ScheduleInput {
  const s = object(v);
  return {
    rules: list(s['rules'], 'Rules', 100).map(rule),
    slots: list(s['slots'], 'Matches', 20_000).map(item => {
      const m = object(item, 'Match');
      const slot = {
        id: text(m['id'], 'Match', 50),
        startAt: optional(m['startAt'], d => dateTime(d, 'Start time')),
        endAt: optional(m['endAt'], d => dateTime(d, 'End time')),
        venueId: optional(m['venueId'], id => text(id, 'Venue', 50)),
      };
      checkTimes(slot.startAt, slot.endAt);
      return slot;
    }),
  };
}
