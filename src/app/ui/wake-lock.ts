import {DestroyRef, inject} from '@angular/core';

/** Keeps the screen on while the page is open, where the browser allows it. Call from a constructor. */
export function wakeLock(): () => void {
  let lock: WakeLockSentinel | undefined;
  let wanted = false;
  const request = async () => {
    if (!wanted || document.hidden) return;
    try {
      lock = await navigator.wakeLock.request('screen');
    } catch {
      // Not supported or not allowed. Everything else works the same.
    }
  };
  // The browser lets go of it whenever the page is hidden.
  document.addEventListener('visibilitychange', request);
  inject(DestroyRef).onDestroy(() => {
    wanted = false;
    document.removeEventListener('visibilitychange', request);
    void lock?.release().catch(() => {});
  });
  return () => {
    wanted = true;
    void request();
  };
}
