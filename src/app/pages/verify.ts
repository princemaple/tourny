import {Component, inject, signal} from '@angular/core';
import {Router, RouterLink} from '@angular/router';

import {I18n} from '../i18n/i18n';
import {Session} from '../session';
import {takeNextUrl} from './login';

@Component({
  selector: 'tn-verify',
  imports: [RouterLink],
  template: `
    @if (problem(); as text) {
      <h1>{{ t('verify.failed') }}</h1>
      <p class="mt-4">{{ text }} <a class="link" routerLink="/login">{{ t('verify.again') }}</a></p>
    } @else {
      <p role="status">{{ t('verify.busy') }}</p>
    }
  `,
})
export class Verify {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  readonly #session = inject(Session);
  readonly #router = inject(Router);
  protected readonly problem = signal<string | null>(null);

  constructor() {
    void this.#verify(location.hash.slice(1));
  }

  async #verify(token: string) {
    try {
      await this.#session.ready;
      await this.#session.verify(token);
      await this.#router.navigateByUrl(takeNextUrl(), {replaceUrl: true});
    } catch (e) {
      this.problem.set((e as Error).message);
    }
  }
}
