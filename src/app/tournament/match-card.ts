import {Component, computed, inject, input} from '@angular/core';

import {indexMatches, matchState} from '../../../shared/results';
import {scoreboard, underway} from '../../../shared/scoring';
import type {Match, Side, Stage} from '../../../shared/types';
import {timeRange} from '../format';
import {I18n} from '../i18n/i18n';
import {Dialogs} from '../ui/dialogs';
import {MatchDialog, MatchDialogData} from './match-dialog';
import {TournamentStore} from './store';

@Component({
  selector: 'tn-match-card',
  host: {class: 'block'},
  template: `
    <div
      class="text-ink relative rounded-sm border bg-white"
      [class]="clash() ? 'border-fault' : 'border-line'"
    >
      @for (row of rows(); track row.side) {
        <div
          class="flex h-7 items-center gap-2 border-l-6 pr-2 pl-2"
          [class]="row.won ? 'border-ball' : 'border-transparent'"
        >
          <span
            class="flex-1 truncate"
            [class.font-semibold]="row.won"
            [class.text-soft]="!row.known || row.lost"
            [title]="row.name"
          >
            {{ row.name }}
          </span>
          <span class="font-sign text-lg tabular-nums" [class.text-soft]="!row.won">{{
            row.score
          }}</span>
          @if (row.live) {
            <span class="font-sign bg-ball min-w-7 px-1 text-center text-lg tabular-nums">{{
              row.live
            }}</span>
          }
        </div>
      }
      <div class="border-line text-soft flex h-6 items-center gap-2 border-t px-2 text-xs">
        <span class="font-semibold">{{ match().seq }}</span>
        <span
          class="flex-1 truncate"
          [class.text-fault]="clash()"
          [title]="clash() ? t('match.clash') : ''"
          >{{ when() }}</span
        >
      </div>
      @if (store.canEdit() && state().state !== 'skipped') {
        <button
          type="button"
          class="hover:ring-ball absolute inset-0 rounded-sm hover:ring-3"
          [attr.aria-label]="
            t('match.editLabel', {n: match().seq, left: rows()[0].name, right: rows()[1].name})
          "
          (click)="edit()"
        ></button>
      }
    </div>
  `,
})
export class MatchCard {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  readonly match = input.required<Match>();
  readonly stage = input.required<Stage>();

  protected readonly store = inject(TournamentStore);
  readonly #dialogs = inject(Dialogs);

  readonly #siblings = computed(() =>
    this.stage().matches.filter(m => m.groupId === this.match().groupId),
  );
  protected readonly state = computed(() =>
    matchState(this.match(), indexMatches(this.#siblings()), this.stage().type),
  );
  protected readonly clash = computed(() => this.store.clashes().has(this.match().id));

  /** The game being played right now, when the match is scored point by point. */
  readonly #playing = computed(() => {
    const {live, bestOf} = this.match();
    const board = live && underway(live) ? scoreboard(live, bestOf) : null;
    return board && !board.done ? board : null;
  });

  protected readonly rows = computed(() => {
    const playing = this.#playing();
    const m = this.match();
    const {state, winner, score} = this.state();
    return (['left', 'right'] as Side[]).map(side => {
      const won = winner === side;
      let shown = '';
      if (m.forfeit) shown = m.forfeit === side ? this.t('match.forfeit') : '';
      // The points say more than "1–0" when there is only one game.
      else if (m.games.length) shown = String(m.bestOf === 1 ? m.games[0][side] : score[side]);
      return {
        side,
        ...this.store.slot(m, side, this.#siblings()),
        won,
        lost: state === 'done' && !!winner && !won,
        score: shown,
        live:
          playing &&
          [playing.set?.[side], playing.points[side]].filter(v => v !== undefined).join(' · '),
      };
    });
  });

  protected readonly when = computed(() => {
    const m = this.match();
    if (this.state().state === 'skipped') return this.t('match.notNeeded');
    const parts = [
      m.startAt && `${this.i18n.day(m.startAt)}, ${timeRange(m.startAt, m.endAt)}`,
      m.venueId && this.store.venues().get(m.venueId),
      m.ifNeeded && this.t('match.ifNeeded'),
    ];
    return parts.filter(Boolean).join(', ');
  });

  protected edit() {
    void this.#dialogs.open<void, MatchDialogData>(
      MatchDialog,
      {match: this.match(), stage: this.stage(), store: this.store},
      '34rem',
    );
  }
}
