import type {
  Game,
  MatchInput,
  Place,
  ScheduleInput,
  ScheduleRule,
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
    throw invalid(`${label} is invalid.`);
  return v as Json;
}

export function list(v: unknown, label: string, max: number): unknown[] {
  if (!Array.isArray(v)) throw invalid(`${label} must be a list.`);
  if (v.length > max) throw invalid(`${label}: ${max} at most.`);
  return v;
}

export function text(v: unknown, label: string, max: number, required = true): string {
  const s = typeof v === 'string' ? v.trim() : v == null && !required ? '' : null;
  if (s === null) throw invalid(`${label} must be text.`);
  if (required && !s) throw invalid(`${label} is required.`);
  if (s.length > max) throw invalid(`${label} is too long (${max} characters at most).`);
  return s;
}

export function int(v: unknown, label: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    throw invalid(`${label} must be a whole number from ${min} to ${max}.`);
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
  if (typeof v !== 'string' || !regex.test(v)) throw invalid(`${label} is invalid.`);
  // Rejects impossible values such as 2026-02-31, which Date would silently roll over.
  const full = regex === DATE ? `${v}T00:00` : regex === TIME ? `2000-01-01T${v}` : v;
  const ms = Date.parse(`${full}Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 16) !== full) {
    throw invalid(`${label} is invalid.`);
  }
  return v;
}
const date = (v: unknown, label: string) => pattern(v, label, DATE);
const time = (v: unknown, label: string) => pattern(v, label, TIME);
const dateTime = (v: unknown, label: string) => pattern(v, label, DATE_TIME);

const bestOf = (v: unknown) => int(v, 'Best of', 1, 99);

export function checkBestOf(n: number, type: StageType) {
  if (type !== 'round_robin' && n % 2 === 0) {
    throw invalid('Best of must be an odd number in elimination stages.');
  }
}

function stageInput(v: unknown): StageInput {
  const s = object(v, 'Stage');
  if (!STAGE_TYPES.includes(s['type'] as StageType)) throw invalid('Stage type is invalid.');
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
  if (meta.length > 50) throw invalid('Extra info: 50 at most.');

  const input: TournamentInput = {
    name: text(t['name'], 'Name', 200),
    description: text(t['description'], 'Description', 10_000, false),
    startOn: optional(t['startOn'], d => date(d, 'Start date')),
    endOn: optional(t['endOn'], d => date(d, 'End date')),
    meta: Object.fromEntries(meta),
    stages: list(t['stages'], 'Stages', 20).map(stageInput),
  };
  if (!input.stages.length) throw invalid('Add at least one stage.');
  if (input.startOn && input.endOn && input.endOn < input.startOn) {
    throw invalid('The end date is before the start date.');
  }
  return input;
}

function game(v: unknown): Game {
  const g = object(v, 'Game');
  return {left: int(g['left'], 'Score', 0, 99_999), right: int(g['right'], 'Score', 0, 99_999)};
}

export function matchInput(v: unknown): MatchInput {
  const m = object(v);
  const input: MatchInput = {};
  if ('games' in m) input.games = list(m['games'], 'Games', 99).map(game);
  if ('forfeit' in m) {
    if (![null, 'left', 'right'].includes(m['forfeit'] as string)) {
      throw invalid('Forfeit is invalid.');
    }
    input.forfeit = m['forfeit'] as MatchInput['forfeit'];
  }
  if ('bestOf' in m) input.bestOf = bestOf(m['bestOf']);
  if ('startAt' in m) input.startAt = optional(m['startAt'], d => dateTime(d, 'Start time'));
  if ('endAt' in m) input.endAt = optional(m['endAt'], d => dateTime(d, 'End time'));
  if ('venueId' in m) input.venueId = optional(m['venueId'], id => text(id, 'Venue', 50));
  return input;
}

export function checkTimes(startAt: string | null, endAt: string | null) {
  if (endAt && !startAt) throw invalid('Set a start time as well as an end time.');
  if (startAt && endAt && endAt <= startAt) throw invalid('The match ends before it starts.');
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
  if (r['type'] !== 'include') throw invalid('Rule is invalid.');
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
