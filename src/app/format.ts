import type {StageType} from '../../shared/types';

// Times are wall-clock times at the venue, so they are formatted as UTC to stay untouched.
const day = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export const formatDay = (date: string) => day.format(new Date(`${date.slice(0, 10)}T00:00Z`));

export function formatDates(startOn: string | null, endOn: string | null) {
  if (!startOn) return endOn ? `Until ${formatDay(endOn)}` : 'No date set';
  return endOn && endOn !== startOn
    ? `${formatDay(startOn)} to ${formatDay(endOn)}`
    : formatDay(startOn);
}

export const timeRange = (startAt: string, endAt: string | null) =>
  endAt ? `${startAt.slice(11)}–${endAt.slice(11)}` : startAt.slice(11);

export const STAGE_TYPES: Record<StageType, string> = {
  round_robin: 'Round robin',
  elimination: 'Single elimination',
  upper_lower: 'Upper and lower brackets',
};

const ordinals = new Intl.PluralRules('en', {type: 'ordinal'});
const SUFFIX: Record<string, string> = {one: 'st', two: 'nd', few: 'rd'};
export const ordinal = (n: number) => `${n}${SUFFIX[ordinals.select(n)] ?? 'th'}`;

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
