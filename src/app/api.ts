import {computed, inject, Injectable, signal} from '@angular/core';

import {Dialogs} from './ui/dialogs';
import {Toaster} from './ui/toasts';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

@Injectable({providedIn: 'root'})
export class Api {
  readonly #dialogs = inject(Dialogs);
  readonly #toaster = inject(Toaster);
  readonly #writes = signal(0);
  readonly busy = computed(() => this.#writes() > 0);

  get<T>(path: string): Promise<T> {
    return this.#send<T>('GET', path);
  }

  /**
   * Sends a change. When it would delete recorded results the server asks first, and so do we.
   * Resolves to null when the user backs out or it failed; the reason has been shown by then.
   */
  async change<T>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) {
    this.#writes.update(n => n + 1);
    try {
      try {
        return await this.#send<T>(method, path, body);
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 409)) throw e;
        const sure = await this.#dialogs.confirm({
          title: 'Delete recorded results?',
          text: e.message,
          action: 'Delete results',
          danger: true,
        });
        return sure ? await this.#send<T>(method, `${path}?force=1`, body) : null;
      }
    } catch (e) {
      this.#toaster.show((e as Error).message, true);
      return null;
    } finally {
      this.#writes.update(n => n - 1);
    }
  }

  async #send<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`/api${path}`, {
        method,
        headers: body === undefined ? {} : {'content-type': 'application/json'},
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError("Can't reach the server. Check your connection and try again.", 0);
    }
    const json = await res.json().catch(() => null);
    if (!res.ok || json === null) {
      throw new ApiError(
        json?.error ?? 'The server did not answer properly. Try again.',
        res.status,
      );
    }
    return json as T;
  }
}
