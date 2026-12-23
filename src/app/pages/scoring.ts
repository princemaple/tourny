import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {RouterLink} from '@angular/router';

import {scoreboard, SPORTS, STANDARD} from '../../../shared/scoring';
import type {Live, Match, Side, Sport, Tournament} from '../../../shared/types';
import {Api, ApiError} from '../api';
import {I18n} from '../i18n/i18n';
import {ScoreboardView} from '../tournament/scoreboard';
import {TournamentStore} from '../tournament/store';
import {Dialogs} from '../ui/dialogs';
import {Toaster} from '../ui/toasts';
import {wakeLock} from '../ui/wake-lock';

const RETRY_MS = 3000;
const SIDES: Side[] = ['left', 'right'];

const newLive = (sport: Sport): Live => ({
  sport,
  first: 'left',
  ...(STANDARD[sport] ?? {to: 1, max: null}),
  noAd: false,
  superTiebreak: false,
  periods: 4,
  log: '',
});

/** A scoreboard to tap at the side of the court. Every tap is saved, and can be taken back. */
@Component({
  selector: 'tn-scoring',
  imports: [FormsModule, RouterLink, ScoreboardView],
  providers: [TournamentStore],
  template: `
    @if (problem(); as text) {
      <h1>{{ t('score.title') }}</h1>
      <p class="mt-4">
        {{ text }}
        <a class="link" [routerLink]="['/tournaments', id()]">{{ t('score.back') }}</a>
      </p>
    } @else if (match(); as m) {
      @if (!started()) {
        <form #f="ngForm" class="mx-auto flex max-w-lg flex-col gap-5" (ngSubmit)="start()">
          <div>
            <h1>{{ t('match.versus', {left: names().left, right: names().right}) }}</h1>
            <p class="text-soft mt-1">{{ t('score.intro') }}</p>
          </div>
          @if (m.games.length || m.forfeit) {
            <p class="note">{{ t('score.replaces') }}</p>
          }
          <label class="field">
            {{ t('score.sport') }}
            <select
              class="input"
              name="sport"
              [ngModel]="setup().sport"
              (ngModelChange)="pick($event)"
            >
              @for (s of sports; track s) {
                <option [value]="s">{{ sportName(s) }}</option>
              }
            </select>
          </label>
          @if (byPoints()) {
            <div class="grid grid-cols-2 gap-3">
              <label class="field">
                {{ t('score.to') }}
                <input
                  class="input"
                  type="number"
                  name="to"
                  required
                  min="1"
                  max="999"
                  [ngModel]="setup().to"
                  (ngModelChange)="set({to: $event})"
                />
                <small>{{ t('score.toHint') }}</small>
              </label>
              <label class="field">
                {{ t('score.max') }}
                <input
                  class="input"
                  type="number"
                  name="max"
                  max="999"
                  [min]="setup().to"
                  [placeholder]="t('score.noMax')"
                  [ngModel]="setup().max"
                  (ngModelChange)="set({max: $event})"
                />
                <small>{{ t('score.maxHint') }}</small>
              </label>
            </div>
            @if (setup().sport === 'badminton') {
              <p class="text-soft -mt-2 text-sm">{{ t('score.badmintonHint') }}</p>
            }
          }
          @if (setup().sport === 'tennis') {
            <label class="flex items-center gap-2">
              <input
                type="checkbox"
                class="accent-court size-5"
                name="noAd"
                [ngModel]="setup().noAd"
                (ngModelChange)="set({noAd: $event})"
              />
              {{ t('score.noAd') }}
            </label>
            <label class="flex items-center gap-2">
              <input
                type="checkbox"
                class="accent-court size-5"
                name="superTiebreak"
                [ngModel]="setup().superTiebreak"
                (ngModelChange)="set({superTiebreak: $event})"
              />
              {{ t('score.superTiebreak') }}
            </label>
          }
          @if (setup().sport === 'basketball') {
            <label class="field">
              {{ t('score.periods') }}
              <select
                class="input"
                name="periods"
                [ngModel]="setup().periods"
                (ngModelChange)="set({periods: $event})"
              >
                <option [ngValue]="4">{{ t('score.quarters') }}</option>
                <option [ngValue]="2">{{ t('score.halves') }}</option>
              </select>
            </label>
          } @else if (setup().sport !== 'other') {
            <label class="field">
              {{ t('score.first') }}
              <select
                class="input"
                name="first"
                [ngModel]="setup().first"
                (ngModelChange)="set({first: $event})"
              >
                @for (side of sides; track side) {
                  <option [value]="side">{{ names()[side] }}</option>
                }
              </select>
            </label>
          }
          <p class="text-soft text-sm">
            {{ t(setup().sport === 'tennis' ? 'score.sets' : 'score.games', {n: m.bestOf}) }}
          </p>
          <div class="flex gap-2">
            <button class="btn btn-main" [disabled]="f.invalid">{{ t('score.start') }}</button>
            <a class="btn" [routerLink]="['/tournaments', id()]">{{ t('cancel') }}</a>
          </div>
        </form>
      } @else if (board(); as b) {
        <h1 class="sr-only">
          {{ t('match.versus', {left: names().left, right: names().right}) }}
        </h1>
        <div class="flex flex-col gap-3 select-none">
          <tn-scoreboard
            class="-mx-4 h-[62dvh] sm:mx-0"
            [match]="m"
            [stage]="stage()!"
            [live]="live()"
            [swapped]="swapped()"
            [tappable]="byRally()"
            (point)="tap($event === 'left' ? '1' : '4')"
          />
          @if (!byRally()) {
            <div class="grid grid-cols-2 gap-4">
              @for (side of order(); track side) {
                <div class="grid grid-cols-3 gap-2">
                  @for (n of [1, 2, 3]; track n) {
                    <button
                      type="button"
                      class="btn btn-main font-sign min-h-16 touch-manipulation px-1 text-2xl font-semibold"
                      [disabled]="b.done"
                      [attr.aria-label]="t('score.addFor', {n, name: names()[side]})"
                      (click)="tap(side === 'left' ? '' + n : '' + (n + 3))"
                    >
                      +{{ n }}
                    </button>
                  }
                  <button
                    type="button"
                    class="btn col-span-3 min-h-12 touch-manipulation"
                    [disabled]="b.done"
                    [attr.aria-label]="t('score.foulBy', {name: names()[side]})"
                    (click)="tap(side === 'left' ? 'f' : 'g')"
                  >
                    {{ t('score.foul') }}
                  </button>
                </div>
              }
            </div>
          }

          <div class="flex flex-wrap items-center gap-2">
            <button type="button" class="btn min-h-12" [disabled]="!live().log" (click)="undo()">
              {{ t('score.undo') }}
            </button>
            @if (live().sport === 'basketball' && !b.done) {
              <button type="button" class="btn btn-main min-h-12" (click)="tap('.')">
                {{ t('score.endPeriod') }}
              </button>
            }
            <button
              type="button"
              class="btn min-h-12"
              [class]="b.changeEnds && !ended() ? 'bg-ball' : ''"
              (click)="swap()"
            >
              {{ t(b.changeEnds && !ended() ? 'score.changeEnds' : 'score.swap') }}
            </button>
            <span class="flex-1"></span>
            <span role="status" class="text-sm" [class]="failing() ? 'text-fault' : 'text-soft'">
              {{ t(failing() ? 'score.unsaved' : 'score.saved') }}
            </span>
            <a
              class="btn min-h-12"
              target="_blank"
              [routerLink]="['/tournaments', id(), 'screen']"
              [queryParams]="{match: m.id}"
              >{{ t('screen.open') }}</a
            >
            <button type="button" class="btn min-h-12" (click)="again()">
              {{ t('score.again') }}
            </button>
            <a
              class="btn min-h-12"
              [class.btn-main]="b.done"
              [routerLink]="['/tournaments', id()]"
              [queryParams]="{tab: stage()!.id}"
              >{{ t('score.back') }}</a
            >
          </div>
        </div>
      }
    } @else {
      <p role="status">{{ t('loading') }}</p>
    }
  `,
})
export class Scoring {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  readonly #api = inject(Api);
  readonly #dialogs = inject(Dialogs);
  readonly #toaster = inject(Toaster);
  protected readonly store = inject(TournamentStore);

  readonly id = input.required<string>();
  readonly matchId = input.required<string>();

  protected readonly sports = SPORTS;
  protected readonly sides = SIDES;
  protected readonly sportName = (s: Sport) => this.t(`sport.${s}`);

  protected readonly stage = computed(() =>
    this.store.tournament()?.stages.find(s => s.matches.some(m => m.id === this.matchId())),
  );
  protected readonly match = computed(() =>
    this.stage()?.matches.find(m => m.id === this.matchId()),
  );
  protected readonly problem = computed(() => {
    const t = this.store.tournament();
    if (!t) return this.store.error();
    if (!t.isOwner) return this.t('form.notOwner');
    const m = this.match();
    if (!m) return this.t('error.notFound');
    return m.left && m.right ? null : this.t('error.waiting');
  });
  protected readonly names = computed(() => {
    const m = this.match()!;
    const all = this.stage()!.matches;
    return {
      left: this.store.slot(m, 'left', all).name,
      right: this.store.slot(m, 'right', all).name,
    };
  });

  /** The choices made before the first point. */
  protected readonly setup = signal(newLive('badminton'));
  protected readonly byPoints = computed(() => !!STANDARD[this.setup().sport]);
  protected readonly started = signal(false);
  /** What is on the board. It runs ahead of what the server has. */
  protected readonly live = signal(newLive('badminton'));
  protected readonly byRally = computed(() => this.live().sport !== 'basketball');
  protected readonly board = computed(() => scoreboard(this.live(), this.match()!.bestOf));

  protected readonly swapped = signal(false);
  protected readonly order = computed(() => (this.swapped() ? SIDES.toReversed() : SIDES));
  /** How many taps there were when the sides were last swapped, to stop reminding. */
  readonly #swappedAt = signal(-1);
  protected readonly ended = computed(() => this.#swappedAt() === this.live().log.length);

  protected readonly failing = signal(false);
  readonly #stayAwake = wakeLock();
  #saved: Live | null = null;
  #sending = false;

  constructor() {
    effect(() => {
      const id = this.id();
      this.matchId();
      untracked(() => void this.#open(id));
    });

    const warn = (e: BeforeUnloadEvent) => {
      if (this.#sending) e.preventDefault();
    };
    addEventListener('beforeunload', warn);
    inject(DestroyRef).onDestroy(() => {
      removeEventListener('beforeunload', warn);
    });
  }

  async #open(id: string) {
    await this.store.load(id);
    const m = this.match();
    if (!m) return;
    if (m.live?.log) {
      this.live.set(m.live);
      this.#saved = m.live;
      this.started.set(true);
      this.#stayAwake();
      return;
    }
    // Most matches of a tournament are played by the same rules.
    const known = m.live ?? this.store.matches().findLast((o: Match) => o.live)?.live;
    if (known) this.setup.set({...known, first: 'left', log: ''});
  }

  protected pick(sport: Sport) {
    this.setup.set({...newLive(sport), first: this.setup().first});
  }

  protected set(change: Partial<Live>) {
    this.setup.update(s => ({...s, ...change}));
  }

  protected start() {
    const {max, ...rest} = this.setup();
    this.live.set({...rest, max: max || null, log: ''});
    this.started.set(true);
    this.#stayAwake();
  }

  protected tap(code: string) {
    this.#change(this.live().log + code);
  }

  protected undo() {
    this.#change(this.live().log.slice(0, -1));
  }

  protected swap() {
    this.swapped.update(v => !v);
    this.#swappedAt.set(this.live().log.length);
  }

  protected async again() {
    const sure =
      !this.live().log ||
      (await this.#dialogs.confirm({
        title: this.t('score.againTitle'),
        text: this.t('score.againText'),
        action: this.t('score.again'),
        danger: true,
      }));
    if (!sure) return;
    this.setup.set({...this.live(), log: ''});
    if (this.live().log) this.#change('');
    this.started.set(false);
  }

  #change(log: string) {
    this.live.update(l => ({...l, log}));
    void this.#send();
  }

  /** Sends the newest state, one request at a time. Taps made meanwhile go with the next one. */
  async #send() {
    if (this.#sending) return;
    this.#sending = true;
    const path = `/tournaments/${this.id()}/matches/${this.matchId()}`;
    while (this.live() !== this.#saved) {
      const live = this.live();
      try {
        await this.#put(path, live);
        this.#saved = live;
        this.failing.set(false);
      } catch (e) {
        const status = e instanceof ApiError ? e.status : 0;
        if (status === 409) {
          const sure = await this.#dialogs.confirm({
            title: this.t('app.loseTitle'),
            text: (e as Error).message,
            action: this.t('app.loseAction'),
            danger: true,
          });
          if (sure) {
            try {
              await this.#put(`${path}?force=1`, live);
              this.#saved = live;
              continue;
            } catch {
              // The next round tries again, and asks again.
              continue;
            }
          }
        } else if (status === 0 || status >= 500 || status === 429) {
          this.failing.set(true);
          await new Promise(resolve => setTimeout(resolve, RETRY_MS));
          continue;
        } else this.#toaster.show((e as Error).message, true);
        // Go back to what the server has.
        this.live.set(this.#saved ?? {...live, log: ''});
        this.#saved = this.live();
      }
    }
    this.#sending = false;
  }

  async #put(path: string, live: Live) {
    const next = await this.#api.request<Tournament | Record<string, never>>('PUT', path, {live});
    // The whole tournament comes back only when a game was finished or reopened.
    if ('stages' in next) this.store.tournament.set(next as Tournament);
  }
}
