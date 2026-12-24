import {Component, inject, input, output} from '@angular/core';

import {TEAM_COLORS} from '../../../shared/scoring';
import type {Side, TeamColor, TeamColors} from '../../../shared/types';
import {I18n} from '../i18n/i18n';

let count = 0;

/** A row of colours for each side to pick from. */
@Component({
  selector: 'tn-team-colors',
  host: {class: 'grid gap-4 sm:grid-cols-2'},
  template: `
    @for (side of order(); track side) {
      <fieldset class="min-w-0">
        <legend class="max-w-full truncate text-sm font-medium">{{ names()[side] }}</legend>
        <div class="mt-2 flex flex-wrap gap-2">
          @for (c of all; track c) {
            <input
              type="radio"
              class="swatch team-{{ c }}"
              [name]="group + side"
              [checked]="colors()[side] === c"
              [title]="t(label(c))"
              [attr.aria-label]="t(label(c))"
              (change)="pick(side, c)"
            />
          }
        </div>
      </fieldset>
    }
  `,
})
export class TeamColorPicker {
  protected readonly t = inject(I18n).t;
  protected readonly all = TEAM_COLORS;
  protected readonly group = `team-colors-${count++}-`;
  protected readonly label = (c: TeamColor) => `color.${c}` as const;

  readonly colors = input.required<TeamColors>();
  readonly names = input.required<Record<Side, string>>();
  readonly order = input<Side[]>(['left', 'right']);
  readonly picked = output<TeamColors>();

  protected pick(side: Side, color: TeamColor) {
    this.picked.emit({...this.colors(), [side]: color});
  }
}
