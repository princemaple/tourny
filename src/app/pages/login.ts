import {Component, effect, inject, input, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Router} from '@angular/router';

import {Api} from '../api';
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
      <h1>Run your tournament from the draw to the final</h1>

      @if (error() === 'github') {
        <p role="alert" class="text-fault font-medium">
          GitHub sign-in didn't go through. Try again, and check that your GitHub email is verified.
        </p>
      }

      @if (sentTo(); as email) {
        <div class="note" role="status">
          @if (devLink(); as link) {
            Development mode: <a class="link" [href]="link">open the sign-in link</a>.
          } @else {
            We sent a sign-in link to <strong>{{ email }}</strong>. It works for 15 minutes.
          }
        </div>
        <button type="button" class="link self-start" (click)="sentTo.set(null)">
          Use another address
        </button>
      } @else {
        @if (session.methods().email) {
          <form class="flex flex-col gap-3" (ngSubmit)="send()">
            <label class="field">
              Email
              <input
                class="input"
                type="email"
                name="email"
                autocomplete="email"
                required
                [(ngModel)]="email"
              />
              <small>We'll email you a link. There is no password.</small>
            </label>
            <button class="btn btn-main" [disabled]="api.busy() || !email">
              Email me a sign-in link
            </button>
          </form>
        }
        @if (session.methods().github) {
          <a class="btn" href="/api/auth/github" (click)="remember()">Sign in with GitHub</a>
        }
        @if (loaded() && !session.methods().email && !session.methods().github) {
          <p class="note">Signing in isn't available right now.</p>
        }
      }
    </div>
  `,
})
export class Login {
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
    });
    if (!res) return;
    this.devLink.set(res.devLink ?? null);
    this.sentTo.set(this.email);
  }
}
