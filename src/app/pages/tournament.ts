import {Component, computed, DestroyRef, effect, inject, input} from '@angular/core';
import {Title} from '@angular/platform-browser';
import {RouterLink} from '@angular/router';

import {isComplete} from '../../../shared/results';
import {champion} from '../../../shared/standings';
import {I18n} from '../i18n/i18n';
import {CalendarView} from '../tournament/calendar-view';
import {SetupView} from '../tournament/setup-view';
import {StageView} from '../tournament/stage-view';
import {TournamentStore} from '../tournament/store';
import {Toaster} from '../ui/toasts';

const REFRESH_MS = 30_000;

@Component({
  selector: 'tn-tournament',
  imports: [RouterLink, SetupView, StageView, CalendarView],
  providers: [TournamentStore],
  template: `
    @if (store.error(); as text) {
      <h1>{{ t('tour.cantOpen') }}</h1>
      <p class="mt-4">
        {{ text }} {{ t('tour.askShared') }}
        <a class="link" routerLink="/">{{ t('yourTournaments') }}</a>
      </p>
    } @else if (store.tournament(); as item) {
      <header class="mb-8 flex flex-col gap-4">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div class="min-w-0">
            <h1>{{ item.name }}</h1>
            <p class="text-soft mt-1 text-lg">{{ dates() }}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <a class="btn" target="_blank" [routerLink]="['/tournaments', item.id, 'screen']">{{
              t('screen.open')
            }}</a>
            @if (item.isOwner) {
              @if (item.isPublic) {
                <button type="button" class="btn" (click)="copyLink()">
                  {{ t('tour.copyLink') }}
                </button>
              }
              <button type="button" class="btn" (click)="share(!item.isPublic)">
                {{ t(item.isPublic ? 'tour.unshare' : 'tour.share') }}
              </button>
              <a class="btn" [routerLink]="['/tournaments', item.id, 'edit']">{{
                t('tour.edit')
              }}</a>
            }
          </div>
        </div>
        @if (winner(); as name) {
          <p class="bg-ball font-sign self-start px-4 py-2 text-2xl font-semibold">
            {{ t('tour.winner', {name}) }}
          </p>
        }
        @if (item.description) {
          <p class="max-w-prose whitespace-pre-line">{{ item.description }}</p>
        }
        @if (meta().length) {
          <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 self-start">
            @for (row of meta(); track row[0]) {
              <dt class="text-soft">{{ row[0] }}</dt>
              <dd class="whitespace-pre-line">{{ row[1] }}</dd>
            }
          </dl>
        }
      </header>

      <nav
        class="border-court mb-8 flex gap-1 overflow-x-auto border-b-4"
        [attr.aria-label]="t('tour.nav')"
      >
        @for (tab of tabs(); track tab.id) {
          <a
            class="font-sign px-4 py-2 text-xl font-semibold whitespace-nowrap -outline-offset-3"
            [class]="
              tab.id === current() ? 'bg-court text-white' : 'text-court hover:bg-court-wash'
            "
            [attr.aria-current]="tab.id === current() ? 'page' : null"
            [routerLink]="[]"
            [queryParams]="{tab: tab.id}"
          >
            {{ tab.name }}
          </a>
        }
      </nav>

      @switch (current()) {
        @case ('participants') {
          <tn-setup-view />
        }
        @case ('schedule') {
          <tn-calendar-view />
        }
        @default {
          @if (stage(); as s) {
            <tn-stage-view [stage]="s" />
          }
        }
      }
    } @else {
      <p role="status">{{ t('loading') }}</p>
    }
  `,
})
export class TournamentPage {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  readonly id = input.required<string>();
  readonly tab = input<string>();

  protected readonly store = inject(TournamentStore);
  readonly #toaster = inject(Toaster);

  protected readonly dates = computed(() => {
    const t = this.store.tournament()!;
    return this.i18n.dates(t.startOn, t.endOn);
  });
  protected readonly meta = computed(() => Object.entries(this.store.tournament()!.meta));
  protected readonly winner = computed(() => {
    const id = champion(this.store.tournament()!.stages);
    return id && this.store.names().get(id);
  });

  protected readonly tabs = computed(() => [
    {id: 'participants', name: this.t('participants')},
    ...this.store.tournament()!.stages.map(s => ({id: s.id, name: s.name})),
    {id: 'schedule', name: this.t('schedule')},
  ]);
  /** Opens on the stage being played, or on the participants before anything is drawn. */
  protected readonly current = computed(() => {
    const tab = this.tab();
    if (this.tabs().some(t => t.id === tab)) return tab!;
    const drawn = this.store.tournament()!.stages.filter(s => s.matches.length);
    const playing = drawn.find(s => !isComplete(s.matches, s.type)) ?? drawn.at(-1);
    return playing?.id ?? 'participants';
  });
  protected readonly stage = computed(() =>
    this.store.tournament()!.stages.find(s => s.id === this.current()),
  );

  constructor() {
    const title = inject(Title);
    effect(() => void this.store.load(this.id()));
    effect(() => title.setTitle(this.store.tournament()?.name ?? 'Tourny'));

    // Spectators see new results as they come in. The timer is for when that isn't possible.
    let followed = false;
    effect(() => {
      const t = this.store.tournament();
      if (!t || t.isOwner || followed) return;
      followed = true;
      this.store.follow(t.id);
    });

    const timer = setInterval(() => {
      const t = this.store.tournament();
      if (t && !t.isOwner && !document.hidden && !this.store.following())
        void this.store.load(t.id);
    }, REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected async share(isPublic: boolean) {
    if (!(await this.store.change('PUT', 'sharing', {isPublic}))) return;
    if (isPublic) await this.copyLink(`${this.t('tour.public')} `);
    else this.#toaster.show(this.t('tour.private'));
  }

  protected async copyLink(prefix = '') {
    const url = `${location.origin}/tournaments/${this.id()}`;
    try {
      await navigator.clipboard.writeText(url);
      this.#toaster.show(prefix + this.t('tour.copied'));
    } catch {
      this.#toaster.show(prefix + this.t('tour.linkIs', {url}));
    }
  }
}
