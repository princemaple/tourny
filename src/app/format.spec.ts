import {expect, it} from 'vitest';

import {clockStep, clockText, minutesText} from './format.ts';

it('shows tenths on a timer in the last minute only', () => {
  const shown = (ms: number) => clockText(clockStep(ms));
  expect([600_000, 60_001, 60_000].map(shown)).toEqual(['10:00', '1:01', '1:00']);
  expect([59_999, 59_900, 9001, 1, 0].map(shown)).toEqual(['1:00', '59.9', '9.1', '0.1', '0.0']);
  expect(minutesText(10)).toBe('0:10');
});
