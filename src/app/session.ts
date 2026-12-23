import {inject, Injectable, signal} from '@angular/core';

import type {User} from '../../shared/types';
import {Api} from './api';

type SessionInfo = {user: User | null; methods: {email: boolean; github: boolean}};

@Injectable({providedIn: 'root'})
export class Session {
  readonly #api = inject(Api);
  readonly user = signal<User | null>(null);
  readonly methods = signal({email: false, github: false});
  readonly ready = this.#load();

  async #load() {
    try {
      const info = await this.#api.get<SessionInfo>('/auth/session');
      this.user.set(info.user);
      this.methods.set(info.methods);
    } catch (e) {
      console.error(e);
    }
  }

  async verify(token: string) {
    const {user} = await this.#verify(token);
    this.user.set(user);
  }

  async #verify(token: string): Promise<{user: User}> {
    const res = await fetch('/api/auth/verify', {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({token}),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error);
    return json;
  }

  async signOut() {
    if (await this.#api.change('POST', '/auth/logout')) this.user.set(null);
  }
}
