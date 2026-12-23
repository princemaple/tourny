import {Component, computed, inject, input} from '@angular/core';

import {standings} from '../../../shared/standings';
import type {Group, Match} from '../../../shared/types';
import type {Key} from '../i18n/en';
import {I18n} from '../i18n/i18n';
import {TournamentStore} from './store';

@Component({
  selector: 'tn-standings-table',
  host: {class: 'block overflow-x-auto'},
  template: `
    <table class="w-full text-left tabular-nums">
      <thead class="border-court border-b-4 text-sm">
        <tr>
          <th class="py-2 pr-2 font-medium" scope="col">
            <span class="sr-only">{{ t('table.position') }}</span>
          </th>
          <th class="w-full py-2 font-medium" scope="col">{{ t('table.participant') }}</th>
          @for (c of columns; track c.key) {
            <th class="px-2 py-2 text-right font-medium whitespace-nowrap" scope="col">
              {{ t(c.key) }}
            </th>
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
            @for (c of columns; track c.key) {
              <td class="px-2 py-1.5 text-right whitespace-nowrap">{{ c.value(s) }}</td>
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
      {{ t('table.note') }}
    </p>
  `,
})
export class StandingsTable {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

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
    key: Key;
    value: (s: ReturnType<typeof standings>[number]) => string | number;
  }[] = [
    {key: 'table.played', value: s => s.played},
    {key: 'table.won', value: s => s.won},
    {key: 'table.drawn', value: s => s.drawn},
    {key: 'table.lost', value: s => s.lost},
    {key: 'table.games', value: s => `${s.gamesFor}–${s.gamesAgainst}`},
    {key: 'table.points', value: s => `${s.pointsFor}–${s.pointsAgainst}`},
  ];
}
