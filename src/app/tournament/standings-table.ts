import {Component, computed, inject, input} from '@angular/core';

import {standings} from '../../../shared/standings';
import type {Group, Match} from '../../../shared/types';
import {TournamentStore} from './store';

@Component({
  selector: 'tn-standings-table',
  host: {class: 'block overflow-x-auto'},
  template: `
    <table class="w-full text-left tabular-nums">
      <thead class="border-court border-b-4 text-sm">
        <tr>
          <th class="py-2 pr-2 font-medium" scope="col"><span class="sr-only">Position</span></th>
          <th class="w-full py-2 font-medium" scope="col">Participant</th>
          @for (c of columns; track c.label) {
            <th class="px-2 py-2 text-right font-medium" scope="col">{{ c.label }}</th>
          }
        </tr>
      </thead>
      <tbody>
        @for (s of rows(); track s.participantId; let i = $index) {
          <tr class="border-line border-b">
            <td
              class="font-sign border-l-6 py-1.5 pr-2 pl-2 text-lg"
              [class]="i < group().winnerCount ? 'border-l-ball' : 'border-l-transparent'"
            >
              {{ i + 1 }}
            </td>
            <th scope="row" class="py-1.5 font-medium">{{ store.names().get(s.participantId) }}</th>
            @for (c of columns; track c.label) {
              <td class="px-2 py-1.5 text-right">{{ c.value(s) }}</td>
            }
          </tr>
        }
        @for (origin of open(); track origin; let i = $index) {
          <tr class="border-line border-b">
            <td class="font-sign border-l-6 border-l-transparent py-1.5 pr-2 pl-2 text-lg">
              {{ rows().length + i + 1 }}
            </td>
            <th scope="row" class="text-soft py-1.5 font-medium">{{ origin }}</th>
            <td [attr.colspan]="columns.length"></td>
          </tr>
        }
      </tbody>
    </table>
    <p class="text-soft mt-2 text-sm">
      Yellow marks who goes through. Ties are split by the results between the tied, then games,
      then points.
    </p>
  `,
})
export class StandingsTable {
  readonly group = input.required<Group>();
  readonly matches = input.required<Match[]>();
  protected readonly store = inject(TournamentStore);
  protected readonly rows = computed(() => standings(this.group().participantIds, this.matches()));

  /** Places whose participant isn't known yet. */
  protected readonly open = computed(() =>
    this.group()
      .places.map(p => this.store.place(p))
      .filter(p => !p.name)
      .map(p => p.origin),
  );

  protected readonly columns: {
    label: string;
    value: (s: ReturnType<typeof standings>[number]) => string | number;
  }[] = [
    {label: 'Played', value: s => s.played},
    {label: 'Won', value: s => s.won},
    {label: 'Drawn', value: s => s.drawn},
    {label: 'Lost', value: s => s.lost},
    {label: 'Games', value: s => `${s.gamesFor}–${s.gamesAgainst}`},
    {label: 'Points', value: s => `${s.pointsFor}–${s.pointsAgainst}`},
  ];
}
