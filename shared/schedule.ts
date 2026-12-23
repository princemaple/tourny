import type {ExcludeRule, Match, ScheduleRule, SlotRule} from './types.ts';

export type Slot = {startAt: string; endAt: string | null; venueId: string | null};

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Stops an endless daily rule from running away when nothing fits its slots. */
const MAX_DAYS = 1000;
const MAX_SLOTS = 20_000;

// Wall-clock times are handled as if they were UTC, so daylight saving never shifts a match.
const toMs = (local: string) => Date.parse(`${local}Z`);
const toLocal = (ms: number) => new Date(ms).toISOString().slice(0, 16);
const dayMs = (date: string) => toMs(`${date}T00:00`);

function* slotsOf(rule: SlotRule, excluded: ExcludeRule[]): Generator<Slot> {
  const lastDay = rule.endOn ? dayMs(rule.endOn) : Infinity;
  const venues = rule.venueIds.length ? rule.venueIds : [null];
  let day = dayMs(rule.startOn);

  for (let n = 0; n < MAX_DAYS; n++, day += rule.repeatDays! * DAY) {
    if (n > 0 && day > lastDay) return;

    if (!excluded.some(e => day >= dayMs(e.startOn) && day <= dayMs(e.endOn))) {
      const date = toLocal(day).slice(0, 10);
      let start = toMs(`${date}T${rule.startAt}`);
      let close = rule.endAt ? toMs(`${date}T${rule.endAt}`) : null;
      // A session that ends "before" it starts runs past midnight.
      if (close !== null && close <= start) close += DAY;
      const midnight = day + DAY;

      do {
        const end = rule.duration ? start + rule.duration * MINUTE : close;
        if (close !== null ? end! > close : start >= midnight) break;
        for (const venueId of venues) {
          yield {startAt: toLocal(start), endAt: end === null ? null : toLocal(end), venueId};
        }
        if (!rule.duration) break;
        start = end! + (rule.gap ?? 0) * MINUTE;
      } while (true);
    }
    if (!rule.repeatDays) return;
  }
}

/** Merges the slots of all rules in time order. */
export function* allSlots(rules: ScheduleRule[]): Generator<Slot> {
  const excluded = rules.filter(r => r.type === 'exclude');
  const queues = rules
    .filter(r => r.type === 'include')
    .map(r => slotsOf(r, excluded))
    .map(gen => ({gen, head: gen.next()}));

  while (true) {
    let next: (typeof queues)[number] | undefined;
    for (const q of queues) {
      if (!q.head.done && (!next || q.head.value.startAt < next.head.value!.startAt)) next = q;
    }
    if (!next) return;
    yield next.head.value!;
    next.head = next.gen.next();
  }
}

type Span = {start: number; end: number};

/** Without an end time, assume the match takes up the rest of the day. */
const span = (s: {startAt: string; endAt: string | null}): Span => ({
  start: toMs(s.startAt),
  end: s.endAt ? toMs(s.endAt) : dayMs(s.startAt.slice(0, 10)) + DAY,
});
const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

/**
 * Hands out slots to matches in the given order. A match only gets a slot when both participants
 * are free, the venue is free, and the matches that decide its participants have finished.
 * `others` keep the times they have, and are planned around.
 */
export function schedule(matches: Match[], rules: ScheduleRule[], others: Match[] = []): Match[] {
  const placed = new Map<string, Span>();
  const slotFor = new Map<string, Slot>();
  const busyPeople = new Map<string, Span[]>();
  const busyVenues = new Map<string, Span[]>();
  const add = (map: Map<string, Span[]>, key: string | null, s: Span) => {
    if (key) map.set(key, [...(map.get(key) ?? []), s]);
  };
  const isBusy = (map: Map<string, Span[]>, key: string | null, s: Span) =>
    !!key && !!map.get(key)?.some(b => overlaps(b, s));

  for (const m of others) {
    if (!m.startAt) continue;
    const s = span({startAt: m.startAt, endAt: m.endAt});
    placed.set(m.id, s);
    add(busyVenues, m.venueId, s);
    add(busyPeople, m.left, s);
    add(busyPeople, m.right, s);
  }

  const sourcesOf = sourceFinder([...matches, ...others]);
  const sources = new Map(matches.map(m => [m.id, sourcesOf(m).map(s => s.id)]));
  const waiting = [...matches];
  const pending = new Set(matches.map(m => m.id));
  let count = 0;
  for (const slot of allSlots(rules)) {
    if (!waiting.length || ++count > MAX_SLOTS) break;
    const s = span(slot);
    if (isBusy(busyVenues, slot.venueId, s)) continue;

    const index = waiting.findIndex(
      m =>
        !isBusy(busyPeople, m.left, s) &&
        !isBusy(busyPeople, m.right, s) &&
        sources.get(m.id)!.every(id => {
          const source = placed.get(id);
          return source ? source.end <= s.start : !pending.has(id);
        }),
    );
    if (index < 0) continue;

    const [m] = waiting.splice(index, 1);
    placed.set(m.id, s);
    slotFor.set(m.id, slot);
    add(busyVenues, slot.venueId, s);
    add(busyPeople, m.left, s);
    add(busyPeople, m.right, s);
  }

  return matches.map(m => ({
    ...m,
    ...(slotFor.get(m.id) ?? {startAt: null, endAt: null, venueId: null}),
  }));
}

/** Finds the matches that decide who plays: earlier in the bracket, or a whole group before it. */
function sourceFinder(all: Match[]) {
  const byId = new Map(all.map(m => [m.id, m]));
  const byGroup = Map.groupBy(all, m => m.groupId);
  return (m: Match): Match[] =>
    [m.leftFeed, m.rightFeed].flatMap(feed => {
      if (!feed) return [];
      return 'matchId' in feed ? (byId.get(feed.matchId) ?? []) : (byGroup.get(feed.groupId) ?? []);
    });
}

/**
 * Ids of matches that clash with another one over a venue or a participant, or that start before
 * it is decided who plays them.
 */
export function clashes(matches: Match[]): Set<string> {
  const timed = matches
    .filter(m => m.startAt)
    .map(m => ({m, s: span({startAt: m.startAt!, endAt: m.endAt})}))
    .sort((a, b) => a.s.start - b.s.start);
  const found = new Set<string>();

  timed.forEach(({m, s}, i) => {
    for (let j = i + 1; j < timed.length && timed[j].s.start < s.end; j++) {
      const n = timed[j].m;
      const people = [n.left, n.right].filter(Boolean);
      if (
        (m.venueId && m.venueId === n.venueId) ||
        people.includes(m.left) ||
        people.includes(m.right)
      ) {
        found.add(m.id).add(n.id);
      }
    }
  });

  const sourcesOf = sourceFinder(matches);
  const ends = new Map(timed.map(({m, s}) => [m.id, s.end]));
  for (const {m, s} of timed) {
    if (sourcesOf(m).some(source => (ends.get(source.id) ?? 0) > s.start)) found.add(m.id);
  }
  return found;
}
