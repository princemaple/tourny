import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import {RouterLink} from '@angular/router';

import {hasResult} from '../../../shared/results';
import {scoreboard, underway} from '../../../shared/scoring';
import type {Live, Match, Stage} from '../../../shared/types';
import {timeRange} from '../format';
import {I18n} from '../i18n/i18n';
import {ScoreboardView} from '../tournament/scoreboard';
import {TournamentStore} from '../tournament/store';
import {wakeLock} from '../ui/wake-lock';

const REFRESH_MS = 30_000;
/** How long a finished match stays up. */
const LINGER_MS = 60_000;
const MOST = 9;

type Entry = {match: Match; stage: Stage; live: Live};

/** For a screen in the hall: every match being scored, side by side, or just the one in `match`. */
@Component({
  selector: 'tn-screen',
  imports: [ScoreboardView, RouterLink],
  providers: [TournamentStore],
  host: {class: 'fixed inset-0 z-50 flex flex-col bg-court-deep text-white'},
  styles: `
    .boards {
      display: grid;
      flex: 1;
      gap: 1vmin;
      grid-template-columns: repeat(var(--wide), minmax(0, 1fr));
      grid-auto-rows: minmax(0, 1fr);
      min-height: 0;
      padding: 0 1vmin 1vmin;
    }
    @media (orientation: portrait) {
      .boards {
        grid-template-columns: repeat(var(--tall), minmax(0, 1fr));
      }
    }
    .bar {
      font-size: clamp(1rem, 2.6vmin, 3rem);
    }
    .next {
      font-size: clamp(1.1rem, 4vmin, 4.5rem);
    }
  `,
  template: `
    @if (store.tournament(); as item) {
      <header
        class="bar font-sign flex items-center gap-[2vmin] px-[2vmin] py-[1vmin] font-semibold"
      >
        <h1 class="min-w-0 flex-1 truncate text-[1.5em]">{{ item.name }}</h1>
        @if (!isFull()) {
          <button
            type="button"
            class="rounded-sm border-2 border-white px-3 py-1 focus-visible:outline-white"
            (click)="full()"
          >
            {{ t('screen.full') }}
          </button>
          <a
            class="underline underline-offset-3 focus-visible:outline-white"
            [routerLink]="['/tournaments', id()]"
            >{{ t('score.back') }}</a
          >
        }
      </header>

      @if (entries().length) {
        <div class="boards" [style.--wide]="columns().wide" [style.--tall]="columns().tall">
          @for (e of entries(); track e.match.id) {
            <tn-scoreboard [match]="e.match" [stage]="e.stage" [live]="e.live" />
          }
        </div>
      } @else {
        <p class="bar px-[2vmin] text-white/85">{{ t('screen.idle') }}</p>
      }

      @if (next().length) {
        <section
          class="bg-runoff px-[2vmin] py-[1.4vmin]"
          [class]="entries().length ? '' : 'mt-[2vmin] flex-1 overflow-hidden'"
        >
          @if (entries().length) {
            <p class="bar truncate">
              <b class="font-sign">{{ t('screen.next') }}</b>
              @for (n of next().slice(0, 3); track n.id) {
                <span class="ml-[2.5vmin]">{{ n.time }} {{ n.players }}</span>
              }
            </p>
          } @else {
            <h2 class="text-[clamp(1.6rem,6vmin,7rem)]">{{ t('screen.next') }}</h2>
            <ul class="next mt-[1vmin] flex flex-col gap-[1.2vmin]">
              @for (n of next(); track n.id) {
                <li class="grid grid-cols-[auto_1fr_auto] items-baseline gap-[2.5vmin]">
                  <span class="font-sign font-semibold tabular-nums">{{ n.time }}</span>
                  <span class="truncate font-semibold">{{ n.players }}</span>
                  <span class="text-[0.7em] text-white/85">{{ n.venue }}</span>
                </li>
              }
            </ul>
          }
        </section>
      }
    } @else if (store.error(); as text) {
      <p class="next m-auto p-6 text-center">{{ text }}</p>
    }
  `,
})
export class Screen {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly store = inject(TournamentStore);
  readonly #host: ElementRef<HTMLElement> = inject(ElementRef);

  readonly id = input.required<string>();
  /** Shows only this match. */
  readonly only = input<string>(undefined, {alias: 'match'});

  readonly #scored = computed((): (Entry & {done: boolean})[] =>
    (this.store.tournament()?.stages ?? []).flatMap(stage =>
      stage.matches.flatMap(match => {
        const {live} = match;
        if (!live || !underway(live)) return [];
        return [{match, stage, live, done: scoreboard(live, match.bestOf).done}];
      }),
    ),
  );
  /** Matches seen being played here that have just ended. */
  readonly #lingering = signal<ReadonlySet<string>>(new Set());
  #playing = new Set<string>();

  protected readonly entries = computed((): Entry[] => {
    const only = this.only();
    const all = this.#scored();
    return only
      ? all.filter(e => e.match.id === only)
      : all.filter(e => !e.done || this.#lingering().has(e.match.id)).slice(0, MOST);
  });
  protected readonly columns = computed(() => {
    const n = this.entries().length;
    return {wide: n > 4 ? 3 : n > 1 ? 2 : 1, tall: n > 4 ? 2 : 1};
  });

  protected readonly next = computed(() =>
    this.only()
      ? []
      : (this.store.tournament()?.stages ?? [])
          .flatMap(s => s.matches.map(m => ({m, s})))
          .filter(({m}) => m.startAt && m.left && m.right && !hasResult(m))
          .sort((a, b) => a.m.startAt!.localeCompare(b.m.startAt!))
          .slice(0, 8)
          .map(({m, s}) => ({
            id: m.id,
            time: timeRange(m.startAt!, null),
            players: this.t('match.versus', {
              left: this.store.slot(m, 'left', s.matches).name,
              right: this.store.slot(m, 'right', s.matches).name,
            }),
            venue: this.store.venues().get(m.venueId ?? '') ?? '',
          })),
  );

  protected readonly isFull = signal(false);

  constructor() {
    wakeLock()();

    effect(onCleanup => {
      const id = this.id();
      untracked(() => {
        void this.store.load(id);
        this.store.follow(id);
      });
      const timer = setInterval(() => {
        if (!this.store.following()) void this.store.load(id);
      }, REFRESH_MS);
      onCleanup(() => clearInterval(timer));
    });

    effect(() => {
      const scored = this.#scored();
      untracked(() => {
        for (const {match, done} of scored) {
          if (!done) this.#playing.add(match.id);
          else if (this.#playing.delete(match.id)) this.#linger(match.id);
        }
      });
    });
  }

  #linger(id: string) {
    this.#lingering.update(set => new Set(set).add(id));
    setTimeout(
      () => this.#lingering.update(set => new Set([...set].filter(other => other !== id))),
      LINGER_MS,
    );
  }

  protected async full() {
    const host = this.#host.nativeElement;
    host.addEventListener('fullscreenchange', () => this.isFull.set(!!document.fullscreenElement));
    try {
      await host.requestFullscreen();
    } catch {
      // Phones may not allow it. The page fills the window anyway.
    }
  }
}
