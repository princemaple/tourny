import {Component, computed, inject, input, output, signal} from '@angular/core';

import {scoreboard, teamColors} from '../../../shared/scoring';
import type {Live, Match, Side, Stage, TeamColors} from '../../../shared/types';
import {I18n} from '../i18n/i18n';
import {ScoreboardView} from './scoreboard';
import {TournamentStore} from './store';
import {TeamColorPicker} from './team-colors';

const SIDES: Side[] = ['left', 'right'];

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
          (picked)="recolor.emit($event)"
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
  /** All taps after each change, undoing included. */
  readonly log = output<string>();
  readonly recolor = output<TeamColors>();

  protected readonly board = computed(() => scoreboard(this.live(), this.match().bestOf));
  protected readonly byRally = computed(() => this.live().sport !== 'basketball');
  protected readonly name = (side: Side) =>
    this.#store.slot(this.match(), side, this.stage().matches).name;

  protected readonly names = computed(() => ({left: this.name('left'), right: this.name('right')}));
  protected readonly colors = computed(() => teamColors(this.live()));
  protected readonly choosing = signal(false);

  protected readonly swapped = signal(false);
  protected readonly order = computed(() => (this.swapped() ? SIDES.toReversed() : SIDES));
  /** How many taps there were when the sides were last swapped, to stop reminding. */
  readonly #swappedAt = signal(-1);
  protected readonly ended = computed(() => this.#swappedAt() === this.live().log.length);

  protected tap(code: string) {
    this.log.emit(this.live().log + code);
  }

  protected undo() {
    this.log.emit(this.live().log.slice(0, -1));
  }

  protected swap() {
    this.swapped.update(v => !v);
    this.#swappedAt.set(this.live().log.length);
  }
}
