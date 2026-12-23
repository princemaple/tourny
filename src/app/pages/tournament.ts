import {Component, computed, DestroyRef, effect, inject, input} from '@angular/core';
import {Title} from '@angular/platform-browser';
import {RouterLink} from '@angular/router';

import {isComplete} from '../../../shared/results';
import {champion} from '../../../shared/standings';
import {formatDates} from '../format';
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
      <h1>Can't open this tournament</h1>
      <p class="mt-4">
        {{ text }} If someone sent you the link, ask them whether it is shared.
        <a class="link" routerLink="/">Your tournaments</a>
      </p>
    } @else if (store.tournament(); as t) {
      <header class="mb-8 flex flex-col gap-4">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div class="min-w-0">
            <h1>{{ t.name }}</h1>
            <p class="text-soft mt-1 text-lg">{{ dates() }}</p>
          </div>
          @if (t.isOwner) {
            <div class="flex flex-wrap items-center gap-2">
              @if (t.isPublic) {
                <button type="button" class="btn" (click)="copyLink()">Copy link</button>
              }
              <button type="button" class="btn" (click)="share(!t.isPublic)">
                {{ t.isPublic ? 'Stop sharing' : 'Share' }}
              </button>
              <a class="btn" [routerLink]="['/tournaments', t.id, 'edit']">Edit</a>
            </div>
          }
        </div>
        @if (winner(); as name) {
          <p class="bg-ball font-sign self-start px-4 py-2 text-2xl font-semibold">
            {{ name }} wins the tournament
          </p>
        }
        @if (t.description) {
          <p class="max-w-prose whitespace-pre-line">{{ t.description }}</p>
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

      <nav class="border-court mb-8 flex gap-1 overflow-x-auto border-b-4" aria-label="Tournament">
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
      <p role="status">Loading…</p>
    }
  `,
})
export class TournamentPage {
  readonly id = input.required<string>();
  readonly tab = input<string>();

  protected readonly store = inject(TournamentStore);
  readonly #toaster = inject(Toaster);

  protected readonly dates = computed(() => {
    const t = this.store.tournament()!;
    return formatDates(t.startOn, t.endOn);
  });
  protected readonly meta = computed(() => Object.entries(this.store.tournament()!.meta));
  protected readonly winner = computed(() => {
    const id = champion(this.store.tournament()!.stages);
    return id && this.store.names().get(id);
  });

  protected readonly tabs = computed(() => [
    {id: 'participants', name: 'Participants'},
    ...this.store.tournament()!.stages.map(s => ({id: s.id, name: s.name})),
    {id: 'schedule', name: 'Schedule'},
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

    // Spectators see new results without reloading.
    const timer = setInterval(() => {
      const t = this.store.tournament();
      if (t && !t.isOwner && !document.hidden) void this.store.load(t.id);
    }, REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected async share(isPublic: boolean) {
    if (!(await this.store.change('PUT', 'sharing', {isPublic}))) return;
    if (isPublic) await this.copyLink('Anyone with the link can now view it. ');
    else this.#toaster.show('Only you can see it now.');
  }

  protected async copyLink(prefix = '') {
    const url = `${location.origin}/tournaments/${this.id()}`;
    try {
      await navigator.clipboard.writeText(url);
      this.#toaster.show(`${prefix}Link copied.`);
    } catch {
      this.#toaster.show(`${prefix}The link is ${url}`);
    }
  }
}
