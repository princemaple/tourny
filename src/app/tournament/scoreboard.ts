import {NgTemplateOutlet} from '@angular/common';
import {Component, computed, inject, input, output} from '@angular/core';

import {scoreboard, teamColors} from '../../../shared/scoring';
import type {Game, Live, Match, Side, Stage} from '../../../shared/types';
import {clockText} from '../format';
import type {Key} from '../i18n/en';
import {I18n} from '../i18n/i18n';
import {countdown} from './countdown';
import {TournamentStore} from './store';

const SIDES: Side[] = ['left', 'right'];
const wins = (games: Game[], side: Side) =>
  games.filter(g => g[side] > g[side === 'left' ? 'right' : 'left']).length;

/**
 * The scoreboard: a court seen from above, one half for each side. It fills whatever space it gets,
 * from a phone to the screen of a hall. When `tappable`, a tap on a half is a point for that side.
 */
@Component({
  selector: 'tn-scoreboard',
  styles: `
    :host {
      display: block;
      container-type: size;
      min-height: 0;
    }
    .court {
      display: grid;
      grid-template-rows: auto minmax(0, 1fr) auto;
      height: 100%;
      padding: min(1.6cqw, 2.4cqh);
      background: var(--color-court);
      color: white;
      font-family: var(--font-sign);
      font-weight: 600;
      line-height: 1;
    }
    .strip {
      display: flex;
      justify-content: space-between;
      gap: 2cqw;
      min-height: 1.4em;
      font-size: clamp(0.8rem, min(3.4cqw, 5.2cqh), 4rem);
    }
    .strip > * {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .timed {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
    }
    /* The timer takes some of the height. */
    .timed + .halves {
      --tallest: 50cqh;
    }
    /* The other text can't get much smaller on a board this short. */
    @container (max-height: 15rem) {
      .halves,
      .timed + .halves {
        --tallest: 38cqh;
      }
    }
    .timed > :last-child {
      text-align: right;
    }
    .clock {
      display: flex;
      align-items: center;
      gap: 0.25em;
      padding: 0.04em 0.2em;
      font-size: clamp(1.1rem, min(8cqw, 12cqh), 9rem);
      font-variant-numeric: tabular-nums;
    }
    /* Two bars while it is paused. */
    .clock.paused::before {
      content: '';
      width: 0.32em;
      height: 0.42em;
      border-inline: 0.11em solid currentColor;
    }
    .clock.closing {
      color: var(--color-ball);
    }
    .clock.up {
      background: var(--color-ball);
      color: var(--color-ink);
    }
    .halves {
      display: grid;
      grid-template-columns: 1fr 1fr;
      border: min(0.7cqw, 1cqh) solid white;
    }
    .half {
      display: grid;
      grid-template-rows: auto minmax(0, 1fr) auto;
      justify-items: center;
      align-items: center;
      min-width: 0;
      padding: min(2cqw, 3cqh) 1.5cqw;
      background: var(--team);
      color: var(--team-ink);
      transition: background-color 0.4s;
    }
    /* The net. */
    .half + .half {
      border-left: min(0.7cqw, 1cqh) solid white;
    }
    button.half {
      touch-action: manipulation;
    }
    button.half:not(:disabled):active {
      filter: brightness(0.85);
    }
    button.half:focus-visible {
      outline: 4px solid var(--team-mark);
      outline-offset: -8px;
    }
    /* The winner's half turns yellow, or only the name if the sides have colours to keep. */
    .won.plain {
      --team: var(--color-ball);
      --team-ink: var(--color-ink);
      --team-mark: var(--color-ink);
    }
    .won:not(.plain) .name {
      padding-inline: 0.4em;
      border: 0.06em solid var(--color-ink);
      background: var(--color-ball);
      color: var(--color-ink);
    }
    .name {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.35em;
      max-width: 100%;
      font-size: clamp(1rem, min(6.2cqw, 10cqh), 9rem);
    }
    .name > span:last-child {
      overflow: hidden;
      padding-block: 0.08em;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ball {
      flex: none;
      width: 0.55em;
      height: 0.55em;
      border-radius: 50%;
      background: var(--team-mark);
    }
    .points {
      font-size: min(calc(88cqw / var(--digits)), var(--tallest, 58cqh));
      font-variant-numeric: tabular-nums;
      line-height: 0.85;
      animation: land 0.28s ease-out;
    }
    @keyframes land {
      from {
        color: var(--team-mark);
        transform: translateY(-7%) scale(1.06);
      }
    }
    .below {
      display: flex;
      align-items: center;
      gap: 0.5em;
      min-height: 1.2em;
      font-size: clamp(1rem, min(5cqw, 8cqh), 7rem);
    }
    .set {
      border: 0.06em solid currentColor;
      padding: 0.1em 0.35em;
      font-size: 1.25em;
    }
    .pip {
      width: 0.5em;
      height: 0.5em;
      border: 0.09em solid currentColor;
      border-radius: 50%;
    }
    .pip.on {
      border-color: var(--team-mark);
      background: var(--team-mark);
    }
  `,
  template: `
    <div class="court" [style.--digits]="digits()">
      <div class="strip pb-1" [class.timed]="left() !== null">
        <span>{{ where() }}</span>
        @if (left(); as ms) {
          <span
            class="clock"
            role="timer"
            [class.paused]="!live().clock?.since"
            [class.closing]="ms <= 10_000"
            [title]="t(live().clock?.since ? 'score.timer' : 'score.timerPaused')"
            >{{ clockText(ms) }}</span
          >
        } @else if (left() === 0) {
          <span class="clock up" role="timer" [title]="t('score.timer')">{{ clockText(0) }}</span>
        }
        <span role="status">{{ headline() }}</span>
      </div>
      <div class="halves">
        @for (side of order(); track side) {
          @if (tappable()) {
            <button
              type="button"
              class="half team-{{ colors()[side] }}"
              [class.won]="winner() === side"
              [class.plain]="plain()"
              [disabled]="board().done"
              [attr.aria-label]="t('score.pointFor', {name: names()[side]})"
              (click)="point.emit(side)"
            >
              <ng-container
                [ngTemplateOutlet]="half"
                [ngTemplateOutletContext]="{$implicit: side}"
              />
            </button>
          } @else {
            <section
              class="half team-{{ colors()[side] }}"
              [class.won]="winner() === side"
              [class.plain]="plain()"
              [attr.aria-label]="names()[side]"
            >
              <ng-container
                [ngTemplateOutlet]="half"
                [ngTemplateOutletContext]="{$implicit: side}"
              />
            </section>
          }
        }
      </div>
      <div class="strip pt-2 tabular-nums">
        <span>{{ finished() }}</span>
        <span>{{ venue() }}</span>
      </div>
    </div>

    <ng-template #half let-side>
      <span class="name">
        @if (board().server === side) {
          <span class="ball" [title]="t('score.serving')"></span>
        }
        <span>{{ name(side) }}</span>
      </span>
      <!-- Tracked by its value, so that a new number lands with a little bounce. -->
      @for (value of [shown(side)]; track value) {
        <span class="points">{{ value }}</span>
      }
      <span class="below">
        @if (board().set; as set) {
          <span class="set tabular-nums">{{ gamesInSet(set, side) }}</span>
        }
        @if (live().sport === 'basketball') {
          <span class="tabular-nums">{{ t('score.fouls', {n: fouls(side)}) }}</span>
        }
        @for (on of pips(side); track $index) {
          <span class="pip" [class.on]="on"></span>
        }
      </span>
    </ng-template>
  `,
  imports: [NgTemplateOutlet],
})
export class ScoreboardView {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly store = inject(TournamentStore);

  readonly match = input.required<Match>();
  readonly stage = input.required<Stage>();
  /** What to show. It can be ahead of what the match has. */
  readonly live = input.required<Live>();
  readonly swapped = input(false);
  readonly tappable = input(false);
  readonly point = output<Side>();

  protected readonly board = computed(() => scoreboard(this.live(), this.match().bestOf));
  protected readonly order = computed(() => (this.swapped() ? SIDES.toReversed() : SIDES));

  protected readonly left = countdown(this.live);
  protected readonly clockText = clockText;

  protected readonly colors = computed(() => teamColors(this.live()));
  protected readonly plain = computed(() => {
    const {left, right} = this.colors();
    return left === right && left !== 'yellow';
  });

  protected readonly names = computed(() => {
    const slot = (side: Side) => this.store.slot(this.match(), side, this.stage().matches).name;
    return {left: slot('left'), right: slot('right')};
  });
  protected readonly name = (side: Side) => this.names()[side];
  protected readonly fouls = (side: Side) => this.board().fouls[side];
  protected readonly gamesInSet = (set: Game, side: Side) => set[side];

  /** Once the match is over, its result stays up: games won, or the points if there was only one. */
  protected readonly shown = (side: Side): string => {
    const {done, games, points} = this.board();
    if (!done) return points[side];
    return String(this.match().bestOf === 1 ? games[0][side] : wins(games, side));
  };
  protected readonly digits = computed(() =>
    Math.max(2, ...SIDES.map(side => this.shown(side).length)),
  );

  protected readonly pips = (side: Side): boolean[] => {
    const {bestOf} = this.match();
    if (bestOf === 1) return [];
    const won = wins(this.board().games, side);
    return Array.from({length: Math.floor(bestOf / 2) + 1}, (_, i) => i < won);
  };
  protected readonly winner = computed((): Side | null => {
    const {done, games} = this.board();
    const [left, right] = [wins(games, 'left'), wins(games, 'right')];
    return !done || left === right ? null : left > right ? 'left' : 'right';
  });

  protected readonly where = computed(() => {
    const {stage, match} = {stage: this.stage(), match: this.match()};
    const group = stage.groups.find(g => g.id === match.groupId);
    return stage.groups.length > 1 && group
      ? `${stage.name}, ${this.t('group.title', {name: group.name})}`
      : stage.name;
  });
  protected readonly venue = computed(
    () => this.store.venues().get(this.match().venueId ?? '') ?? '',
  );
  protected readonly finished = computed(() =>
    this.board()
      .games.map(g =>
        this.order()
          .map(side => g[side])
          .join('–'),
      )
      .join(', '),
  );

  protected readonly headline = computed(() => {
    const b = this.board();
    const winner = this.winner();
    if (b.done) {
      return winner ? this.t('stage.wins', {names: this.names()[winner]}) : '';
    }
    const {sport, periods} = this.live();
    const parts: string[] = [];
    if (this.match().bestOf > 1) {
      const key: Key = sport === 'tennis' ? 'score.set' : 'match.game';
      parts.push(this.t(key, {n: b.games.length + 1}));
    }
    if (b.tiebreak) parts.push(this.t('score.tiebreak'));
    if (sport === 'basketball') {
      const key: Key = periods === 4 ? 'score.quarter' : 'score.half';
      parts.push(
        b.period > periods
          ? this.t('score.overtime', {n: b.period - periods})
          : this.t(key, {n: b.period}),
      );
    }
    return parts.join(', ');
  });
}
