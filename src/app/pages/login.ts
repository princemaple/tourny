import {Component, effect, inject, input, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Router} from '@angular/router';

import {Api} from '../api';
import {I18n} from '../i18n/i18n';
import {Session} from '../session';

const NEXT = 'tourny.next';

/** Where to go after signing in. The link in the email may open in a new tab. */
export function takeNextUrl(): string {
  const next = localStorage.getItem(NEXT);
  localStorage.removeItem(NEXT);
  return next?.startsWith('/') && !next.startsWith('//') ? next : '/';
}

@Component({
  selector: 'tn-login',
  imports: [FormsModule],
  template: `
    <div class="mx-auto flex max-w-md flex-col gap-6 py-6">
      <h1>{{ t('login.title') }}</h1>

      @if (error() === 'github') {
        <p role="alert" class="text-fault font-medium">
          {{ t('login.githubFailed') }}
        </p>
      }

      @if (sentTo(); as email) {
        <div class="note" role="status">
          @if (devLink(); as link) {
            {{ t('login.dev') }} <a class="link" [href]="link">{{ t('login.devLink') }}</a>
          } @else {
            {{ t('login.sent', {email}) }}
          }
        </div>
        <button type="button" class="link self-start" (click)="sentTo.set(null)">
          {{ t('login.other') }}
        </button>
      } @else {
        @if (session.methods().email) {
          <form class="flex flex-col gap-3" (ngSubmit)="send()">
            <label class="field">
              {{ t('login.email') }}
              <input
                class="input"
                type="email"
                name="email"
                autocomplete="email"
                required
                [(ngModel)]="email"
              />
              <small>{{ t('login.hint') }}</small>
            </label>
            <button class="btn btn-main" [disabled]="api.busy() || !email">
              {{ t('login.send') }}
            </button>
          </form>
        }
        @if (session.methods().github) {
          <a class="btn" href="/api/auth/github" (click)="remember()">{{ t('login.github') }}</a>
        }
        @if (loaded() && !session.methods().email && !session.methods().github) {
          <p class="note">{{ t('login.off') }}</p>
        }
      }
    </div>
  `,
})
export class Login {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  readonly error = input<string>();
  readonly next = input<string>();

  protected readonly api = inject(Api);
  protected readonly session = inject(Session);
  protected readonly loaded = signal(false);
  protected readonly sentTo = signal<string | null>(null);
  protected readonly devLink = signal<string | null>(null);
  protected email = '';

  constructor() {
    const router = inject(Router);
    void this.session.ready.then(() => this.loaded.set(true));
    effect(() => {
      if (this.session.user()) void router.navigateByUrl('/');
    });
  }

  protected remember() {
    localStorage.setItem(NEXT, this.next() ?? '/');
  }

  protected async send() {
    this.remember();
    const res = await this.api.change<{devLink?: string}>('POST', '/auth/email', {
      email: this.email,
      lang: this.i18n.lang(),
    });
    if (!res) return;
    this.devLink.set(res.devLink ?? null);
    this.sentTo.set(this.email);
  }
}
