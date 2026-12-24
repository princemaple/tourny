import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import {fullTime, scoreboard, teamColors, timeLeft, withLog} from '../../../shared/scoring';
import type {Clock, Live, Match, Side, Stage} from '../../../shared/types';
import {minutesText} from '../format';
import {I18n} from '../i18n/i18n';
import {Buzzer} from '../ui/buzzer';
import {ServerTime} from '../ui/server-time';
import {countdown} from './countdown';
import {ScoreboardView} from './scoreboard';
import {TournamentStore} from './store';
import {TeamColorPicker} from './team-colors';

const SIDES: Side[] = ['left', 'right'];
const MOST_MS = 99 * 60_000 + 59_000;

/** The scoreboard with everything needed to keep score. More buttons can be put inside. */
@Component({
  selector: 'tn-score-pad',
  imports: [ScoreboardView, TeamColorPicker],
  host: {class: 'flex flex-col gap-3 select-none'},
  template: `
    @if (board(); as b) {
      <tn-scoreboard
        [class]="boardClass()"
        [match]="match()"
        [stage]="stage()"
        [live]="live()"
        [swapped]="swapped()"
        [tappable]="byRally()"
        (point)="tap($event === 'left' ? '1' : '4')"
      />
      @if (live().clock; as c) {
        @if (!b.done) {
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              class="btn btn-main min-h-14 flex-1 touch-manipulation text-lg"
              [disabled]="left() === 0"
              (click)="toggle(c)"
            >
              {{ t(c.since !== null && left() ? 'score.timerPause' : 'score.timerStart') }}
            </button>
            <button
              type="button"
              class="btn min-h-14"
              [attr.aria-expanded]="adjusting()"
              (click)="adjusting.set(!adjusting())"
            >
              {{ t('score.timerAdjust') }}
            </button>
          </div>
          @if (adjusting()) {
            <div
              class="flex flex-wrap gap-2"
              role="group"
              [attr.aria-label]="t('score.timerAdjust')"
            >
              @for (n of [-60, -10, -1, 1, 10, 60]; track n) {
                <button
                  type="button"
                  class="btn min-h-12 touch-manipulation px-3 tabular-nums"
                  (click)="adjust(c, n)"
                >
                  {{ n < 0 ? '−' : '+' }}{{ minutesText(n < 0 ? -n : n) }}
                </button>
              }
              <button type="button" class="btn min-h-12" (click)="reset(c)">
                {{ t('score.timerReset') }}
              </button>
            </div>
          }
        }
      }
      @if (!byRally()) {
        <div class="grid grid-cols-2 gap-4">
          @for (side of order(); track side) {
            <div class="grid grid-cols-3 gap-2">
              @for (n of [1, 2, 3]; track n) {
                <button
                  type="button"
                  class="btn btn-team team-{{
                    colors()[side]
                  }} font-sign min-h-16 touch-manipulation px-1 text-2xl font-semibold"
                  [disabled]="b.done"
                  [attr.aria-label]="t('score.addFor', {n, name: name(side)})"
                  (click)="tap(side === 'left' ? '' + n : '' + (n + 3))"
                >
                  +{{ n }}
                </button>
              }
              <button
                type="button"
                class="btn col-span-3 min-h-12 touch-manipulation"
                [disabled]="b.done"
                [attr.aria-label]="t('score.foulBy', {name: name(side)})"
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
          <button
            type="button"
            class="btn min-h-12"
            [class]="left() === 0 ? 'bg-ball' : 'btn-main'"
            (click)="tap('.')"
          >
            {{ t('score.endPeriod') }}
          </button>
        } @else if (live().clock && !b.done) {
          <button
            type="button"
            class="btn min-h-12"
            [class]="left() === 0 ? 'bg-ball' : ''"
            [disabled]="b.points.left === b.points.right"
            (click)="tap('.')"
          >
            {{ t('score.endGame') }}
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
        <button
          type="button"
          class="btn min-h-12"
          [attr.aria-expanded]="choosing()"
          (click)="choosing.set(!choosing())"
        >
          {{ t('score.colors') }}
        </button>
        <ng-content />
      </div>
      @if (choosing()) {
        <tn-team-colors
          class="border-line border-t pt-3"
          [colors]="colors()"
          [names]="names()"
          [order]="order()"
          (picked)="edit.emit({colors: $event})"
        />
      }
    }
  `,
})
export class ScorePad {
  protected readonly t = inject(I18n).t;
  readonly #store = inject(TournamentStore);

  readonly match = input.required<Match>();
  readonly stage = input.required<Stage>();
  readonly live = input.required<Live>();
  readonly boardClass = input('-mx-4 h-[62dvh] sm:mx-0');
  /** What is different after a tap: the taps, the timer or the colours. */
  readonly edit = output<Partial<Live>>();

  protected readonly board = computed(() => scoreboard(this.live(), this.match().bestOf));
  protected readonly byRally = computed(() => this.live().sport !== 'basketball');
  protected readonly name = (side: Side) =>
    this.#store.slot(this.match(), side, this.stage().matches).name;

  protected readonly names = computed(() => ({left: this.name('left'), right: this.name('right')}));
  protected readonly colors = computed(() => teamColors(this.live()));
  readonly #time = inject(ServerTime);
  readonly #buzzer = new Buzzer();
  protected readonly left = countdown(this.live);
  protected readonly minutesText = minutesText;
  protected readonly adjusting = signal(false);

  protected readonly choosing = signal(false);

  protected readonly swapped = signal(false);
  protected readonly order = computed(() => (this.swapped() ? SIDES.toReversed() : SIDES));
  /** How many taps there were when the sides were last swapped, to stop reminding. */
  readonly #swappedAt = signal(-1);
  protected readonly ended = computed(() => this.#swappedAt() === this.live().log.length);

  constructor() {
    let ran = false;
    effect(() => {
      const up = this.left() === 0;
      const running = this.live().clock?.since != null;
      if (up && ran && running) this.#buzzer.sound();
      ran = running && !up;
    });
    inject(DestroyRef).onDestroy(() => this.#buzzer.close());
  }

  protected tap(code: string) {
    this.#setLog(this.live().log + code);
  }

  protected undo() {
    this.#setLog(this.live().log.slice(0, -1));
  }

  #setLog(log: string) {
    this.edit.emit(withLog(this.live(), log, this.match().bestOf, this.#time.now()));
  }

  protected toggle(clock: Clock) {
    this.#buzzer.ready();
    const now = this.#time.now();
    const since = clock.since === null ? now : null;
    this.edit.emit({clock: {...clock, left: timeLeft(clock, now), since}});
  }

  protected adjust(clock: Clock, seconds: number) {
    const now = this.#time.now();
    const wanted = timeLeft(clock, now) + seconds * 1000;
    const left = Math.min(MOST_MS, Math.max(0, wanted));
    // At zero it has stopped. More time does not set it off again.
    const since = clock.since !== null && this.left() ? now : null;
    this.edit.emit({clock: {...clock, left, since}});
  }

  protected reset(clock: Clock) {
    this.edit.emit({clock: {...clock, left: fullTime(this.live(), this.board()), since: null}});
  }

  protected swap() {
    this.swapped.update(v => !v);
    this.#swappedAt.set(this.live().log.length);
  }
}
