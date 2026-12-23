import {Component, inject} from '@angular/core';
import {Router, RouterLink, RouterOutlet} from '@angular/router';

import {Api} from './api';
import {Session} from './session';
import {Toasts} from './ui/toasts';

@Component({
  selector: 'tn-root',
  imports: [RouterOutlet, RouterLink, Toasts],
  template: `
    <header class="bg-runoff text-white">
      <div class="mx-auto flex min-h-14 max-w-7xl items-center gap-4 px-4">
        <a routerLink="/" class="font-sign text-2xl font-semibold focus-visible:outline-white">
          Tourny
        </a>
        @if (api.busy()) {
          <span role="status" class="text-sm text-white/80">Saving…</span>
        }
        <span class="flex-1"></span>
        <a
          routerLink="/guide"
          class="inline-flex min-h-10 items-center px-2 font-medium underline underline-offset-3 focus-visible:outline-white"
        >
          Guide
        </a>
        @if (session.user(); as user) {
          <span class="hidden truncate text-sm sm:block">{{ user.email }}</span>
          <button
            type="button"
            class="min-h-10 px-2 font-medium underline underline-offset-3 focus-visible:outline-white"
            (click)="signOut()"
          >
            Sign out
          </button>
        }
      </div>
    </header>
    <main class="mx-auto max-w-7xl px-4 py-8">
      <router-outlet />
    </main>
    <tn-toasts />
  `,
})
export class App {
  protected readonly session = inject(Session);
  protected readonly api = inject(Api);
  readonly #router = inject(Router);

  protected async signOut() {
    await this.session.signOut();
    await this.#router.navigateByUrl('/login');
  }
}
