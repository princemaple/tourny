import {Component, computed, inject} from '@angular/core';

import type {Match, Stage} from '../../../shared/types';
import {I18n} from '../i18n/i18n';
import {MatchCard} from './match-card';
import {TournamentStore} from './store';

type Entry = {match: Match; stage: Stage};

/** Every match with a time, across all stages, day by day. */
@Component({
  selector: 'tn-calendar-view',
  imports: [MatchCard],
  host: {class: 'flex flex-col gap-10'},
  template: `
    @for (day of days(); track day.date) {
      <section>
        <h2 class="mb-4">{{ day.title }}</h2>
        <div class="flex flex-col gap-4">
          @for (slot of day.slots; track slot.time) {
            <div class="border-line grid grid-cols-[4rem_1fr] gap-3 border-t pt-3">
              <h3 class="tabular-nums">{{ slot.time }}</h3>
              <div class="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3">
                @for (e of slot.entries; track e.match.id) {
                  <tn-match-card [match]="e.match" [stage]="e.stage" />
                }
              </div>
            </div>
          }
        </div>
      </section>
    } @empty {
      <p class="note">{{ t('plan.nothing') }}</p>
    }
  `,
})
export class CalendarView {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  readonly #store = inject(TournamentStore);

  protected readonly days = computed(() => {
    const entries = this.#store
      .tournament()!
      .stages.flatMap(stage => stage.matches.map((match): Entry => ({match, stage})))
      .filter(e => e.match.startAt)
      .sort((a, b) => a.match.startAt!.localeCompare(b.match.startAt!));

    return [...Map.groupBy(entries, e => e.match.startAt!.slice(0, 10))].map(([date, list]) => ({
      date,
      title: this.i18n.day(date),
      slots: [...Map.groupBy(list, e => e.match.startAt!.slice(11))].map(([time, entries]) => ({
        time,
        entries,
      })),
    }));
  });
}
