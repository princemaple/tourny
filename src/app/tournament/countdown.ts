import {computed, effect, inject, signal} from '@angular/core';

import {timeLeft} from '../../../shared/scoring';
import type {Live} from '../../../shared/types';
import {ServerTime} from '../ui/server-time';

const TICK_MS = 100;

/** Seconds left on the timer of a match, or null without one. Call from a constructor or field. */
export function countdown(live: () => Live) {
  const time = inject(ServerTime);
  const now = signal(0);
  const clock = computed(() => live().clock);

  effect(onCleanup => {
    const c = clock();
    if (!c) return;
    time.sync();
    now.set(time.now());
    if (c.since === null) return;
    const timer = setInterval(() => now.set(time.now()), TICK_MS);
    onCleanup(() => clearInterval(timer));
  });

  return computed(() => {
    const c = clock();
    return c ? Math.ceil(timeLeft(c, now()) / 1000) : null;
  });
}

export const clockText = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
