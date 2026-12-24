import {Component, inject} from '@angular/core';
import {Router, RouterLink, RouterOutlet} from '@angular/router';

import {Api} from './api';
import {I18n, Lang, LANGUAGES} from './i18n/i18n';
import {Session} from './session';
import {Toasts} from './ui/toasts';

@Component({
  selector: 'tn-root',
  imports: [RouterOutlet, RouterLink, Toasts],
  template: `
    <header class="bg-runoff text-white">
      <div class="mx-auto flex min-h-14 max-w-7xl items-center gap-4 px-4 max-sm:gap-1">
        <a
          routerLink="/"
          class="font-sign flex items-center gap-2 text-2xl font-semibold focus-visible:outline-white"
          ><img src="favicon.svg" alt="" width="32" height="32" class="size-8 max-w-none" /><span
            class="max-sm:sr-only"
            >Tourny</span
          ></a
        >
        @if (api.busy()) {
          <span role="status" class="text-sm text-white/80">{{ t('app.saving') }}</span>
        }
        <span class="flex-1"></span>
        <a
          routerLink="/guide"
          class="inline-flex min-h-10 items-center px-2 font-medium whitespace-nowrap underline underline-offset-3 focus-visible:outline-white"
          >{{ t('app.guide') }}</a
        >
        <select
          class="bg-runoff min-h-10 max-w-32 min-w-0 px-1 font-medium focus-visible:outline-white"
          [attr.aria-label]="t('app.language')"
          (change)="choose($any($event.target).value)"
        >
          @for (l of languages; track l[0]) {
            <option [value]="l[0]" [lang]="l[0]" [selected]="l[0] === i18n.lang()">
              {{ l[1] }}
            </option>
          }
        </select>
        @if (session.user(); as user) {
          <span class="hidden truncate text-sm sm:block">{{ user.email }}</span>
          <button
            type="button"
            class="min-h-10 px-2 font-medium whitespace-nowrap underline underline-offset-3 focus-visible:outline-white"
            (click)="signOut()"
          >
            {{ t('app.signOut') }}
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
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly languages = Object.entries(LANGUAGES);

  protected readonly session = inject(Session);
  protected readonly api = inject(Api);
  readonly #router = inject(Router);

  protected choose(lang: Lang) {
    void this.i18n.choose(lang);
  }

  protected async signOut() {
    await this.session.signOut();
    await this.#router.navigateByUrl('/login');
  }
}
