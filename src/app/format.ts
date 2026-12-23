import type {StageType} from '../../shared/types';

export const timeRange = (startAt: string, endAt: string | null) =>
  endAt ? `${startAt.slice(11)}–${endAt.slice(11)}` : startAt.slice(11);

export const STAGE_TYPES: StageType[] = ['round_robin', 'elimination', 'upper_lower'];
