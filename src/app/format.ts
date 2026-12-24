import type {StageType} from '../../shared/types';

export const timeRange = (startAt: string, endAt: string | null) =>
  endAt ? `${startAt.slice(11)}–${endAt.slice(11)}` : startAt.slice(11);

export const STAGE_TYPES: StageType[] = ['round_robin', 'elimination', 'upper_lower'];

const MINUTE_MS = 60_000;

/** Milliseconds as a timer shows them: whole seconds, and tenths in the last minute. */
export function clockStep(ms: number): number {
  const step = ms < MINUTE_MS ? 100 : 1000;
  // Rounded up, so that zero means that time is up.
  return Math.ceil(ms / step) * step;
}

export const minutesText = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export const clockText = (ms: number) =>
  ms < MINUTE_MS ? (ms / 1000).toFixed(1) : minutesText(ms / 1000);
