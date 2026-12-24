import {Component, computed, effect, inject, input, signal} from '@angular/core';

import {newLive, SPORTS} from '../../../shared/scoring';
import type {Sport, TeamColors} from '../../../shared/types';
import {I18n} from '../i18n/i18n';
import {ScorePad} from '../tournament/score-pad';
import {TournamentStore} from '../tournament/store';
import {NEAR_THE_END, SampleNames, scoringExample} from './examples';

const start = (sport: Sport) => ({...newLive(sport), log: NEAR_THE_END[sport]});

/** The real scoreboard on a made-up match. Nothing leaves the page. */
@Component({
  selector: 'tn-try-scoring',
  imports: [ScorePad],
  providers: [TournamentStore],
  host: {class: 'border-line flex flex-col gap-4 border-y py-6'},
  template: `
    <div class="flex flex-wrap gap-2" role="group" [attr.aria-label]="t('score.sport')">
      @for (s of sports; track s) {
        <button
          type="button"
          class="btn"
          [class.btn-main]="s === live().sport"
          [attr.aria-pressed]="s === live().sport"
          (click)="pick(s)"
        >
          {{ sportName(s) }}
        </button>
      }
    </div>
    @if (store.tournament()?.stages?.[0]; as stage) {
      <tn-score-pad
        boardClass="h-[min(26rem,60dvh)]"
        [match]="stage.matches[0]"
        [stage]="stage"
        [live]="live()"
        (log)="log($event)"
        (recolor)="recolor($event)"
      >
        <span class="flex-1"></span>
        <button type="button" class="btn min-h-12" (click)="pick(live().sport)">
          {{ t('score.again') }}
        </button>
      </tn-score-pad>
    }
  `,
})
export class TryScoring {
  protected readonly t = inject(I18n).t;
  protected readonly store = inject(TournamentStore);
  readonly names = input.required<SampleNames>();

  protected readonly sports = SPORTS;
  protected readonly sportName = (s: Sport) => this.t(`sport.${s}`);
  protected readonly live = signal(start('badminton'));
  readonly #bestOf = computed(() => (this.live().sport === 'basketball' ? 1 : 3));

  constructor() {
    effect(() => this.store.tournament.set(scoringExample(this.names(), this.#bestOf())));
  }

  protected pick(sport: Sport) {
    this.live.set(start(sport));
  }

  protected recolor(colors: TeamColors) {
    this.live.update(l => ({...l, colors}));
  }

  protected log(log: string) {
    this.live.update(l => ({...l, log}));
  }
}
