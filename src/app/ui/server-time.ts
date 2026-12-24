import {inject, Injectable} from '@angular/core';

import {Api} from '../api';

/** The server's clock, so that a timer shows the same on devices whose own clocks differ. */
@Injectable({providedIn: 'root'})
export class ServerTime {
  readonly #api = inject(Api);
  #ahead = 0;
  #asked = false;

  readonly now = () => Math.round(Date.now() + this.#ahead);

  /** Compares the clocks once. Without a connection the device's own has to do. */
  sync() {
    if (this.#asked) return;
    this.#asked = true;
    this.#compare().catch(() => {
      this.#asked = false;
    });
  }

  async #compare() {
    let quickest = Infinity;
    for (let i = 0; i < 3; i++) {
      const sent = Date.now();
      const {now} = await this.#api.get<{now: number}>('/time');
      const took = Date.now() - sent;
      // The quicker the answer, the less it can be off.
      if (took >= quickest) continue;
      quickest = took;
      this.#ahead = now + took / 2 - Date.now();
    }
  }
}
