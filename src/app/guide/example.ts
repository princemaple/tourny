import {Component, effect, inject, input} from '@angular/core';

import type {Tournament} from '../../../shared/types';
import {StageView} from '../tournament/stage-view';
import {TournamentStore} from '../tournament/store';

/** One stage of a made-up tournament, drawn by the same components as a real one. */
@Component({
  selector: 'tn-example',
  imports: [StageView],
  providers: [TournamentStore],
  host: {class: 'border-line block border-y py-6'},
  template: `
    @if (store.tournament()?.stages?.[index()]; as stage) {
      <tn-stage-view [stage]="stage" [exports]="false" />
    }
  `,
})
export class Example {
  readonly tournament = input.required<Tournament>();
  readonly index = input(0);
  protected readonly store = inject(TournamentStore);

  constructor() {
    effect(() => this.store.tournament.set(this.tournament()));
  }
}
