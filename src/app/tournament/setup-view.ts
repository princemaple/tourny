import {Component, inject} from '@angular/core';

import type {Participant, Venue} from '../../../shared/types';
import {Dialogs} from '../ui/dialogs';
import {Icon} from '../ui/icon';
import {TournamentStore} from './store';

@Component({
  selector: 'tn-setup-view',
  imports: [Icon],
  host: {class: 'grid items-start gap-10 lg:grid-cols-[2fr_1fr]'},
  template: `
    @let t = store.tournament()!;
    <section>
      <div class="mb-3 flex flex-wrap items-end justify-between gap-2">
        <h2>Participants</h2>
        @if (store.canEdit()) {
          <button
            type="button"
            class="btn"
            [class.btn-main]="!t.participants.length"
            (click)="addParticipants()"
          >
            Add participants
          </button>
        }
      </div>
      <ol class="border-line border-y sm:columns-2 sm:gap-8">
        @for (
          p of t.participants;
          track p.id;
          let i = $index;
          let first = $first;
          let last = $last
        ) {
          <li class="border-line flex min-h-10 break-inside-avoid items-center gap-2 border-b">
            <span class="text-soft w-7 text-right text-sm tabular-nums">{{ i + 1 }}</span>
            <span class="min-w-0 flex-1 truncate">{{ p.name }}</span>
            @if (store.canEdit()) {
              <button
                type="button"
                class="btn-icon"
                [disabled]="first"
                [attr.aria-label]="'Seed ' + p.name + ' higher'"
                (click)="move(i, -1)"
              >
                <tn-icon name="up" />
              </button>
              <button
                type="button"
                class="btn-icon"
                [disabled]="last"
                [attr.aria-label]="'Seed ' + p.name + ' lower'"
                (click)="move(i, 1)"
              >
                <tn-icon name="down" />
              </button>
              <button
                type="button"
                class="btn-icon"
                [attr.aria-label]="'Rename ' + p.name"
                (click)="rename(p)"
              >
                <tn-icon name="edit" />
              </button>
              <button
                type="button"
                class="btn-icon"
                [attr.aria-label]="'Remove ' + p.name"
                (click)="store.change('DELETE', 'participants/' + p.id)"
              >
                <tn-icon name="close" />
              </button>
            }
          </li>
        } @empty {
          <li class="text-soft py-4">
            {{
              store.canEdit()
                ? 'Add the teams or players, strongest first if you want them seeded.'
                : 'No participants yet.'
            }}
          </li>
        }
      </ol>
    </section>

    <section>
      <div class="mb-3 flex flex-wrap items-end justify-between gap-2">
        <h2>Venues</h2>
        @if (store.canEdit()) {
          <button type="button" class="btn" (click)="editVenue()">Add venue</button>
        }
      </div>
      <ul class="divide-line border-line divide-y border-y">
        @for (v of t.venues; track v.id) {
          <li class="flex items-start gap-1 py-2">
            <div class="min-w-0 flex-1">
              <p class="font-medium">{{ v.name }}</p>
              <p class="text-soft text-sm whitespace-pre-line">{{ v.description }}</p>
            </div>
            @if (store.canEdit()) {
              <button
                type="button"
                class="btn-icon"
                [attr.aria-label]="'Edit ' + v.name"
                (click)="editVenue(v)"
              >
                <tn-icon name="edit" />
              </button>
              <button
                type="button"
                class="btn-icon"
                [attr.aria-label]="'Remove ' + v.name"
                (click)="store.change('DELETE', 'venues/' + v.id)"
              >
                <tn-icon name="close" />
              </button>
            }
          </li>
        } @empty {
          <li class="text-soft py-4">
            {{
              store.canEdit()
                ? 'Add each court or table, so that matches can be played side by side.'
                : 'No venues listed.'
            }}
          </li>
        }
      </ul>
    </section>
  `,
})
export class SetupView {
  protected readonly store = inject(TournamentStore);
  readonly #dialogs = inject(Dialogs);

  protected async addParticipants() {
    const input = await this.#dialogs.prompt<{names: string}>({
      title: 'Add participants',
      action: 'Add participants',
      fields: [
        {
          name: 'names',
          label: 'Names',
          type: 'textarea',
          placeholder: 'Team Smith\nTeam Jones',
          hint: 'One team or player per line.',
        },
      ],
    });
    const names = input?.names
      .split('\n')
      .map(n => n.trim())
      .filter(Boolean);
    if (names?.length) await this.store.change('POST', 'participants', {names});
  }

  protected async rename(p: Participant) {
    const input = await this.#dialogs.prompt<{name: string}>({
      title: `Rename ${p.name}`,
      action: 'Save name',
      fields: [{name: 'name', label: 'Name', value: p.name}],
    });
    if (input) await this.store.change('PUT', `participants/${p.id}`, input);
  }

  protected move(i: number, by: number) {
    const ids = this.store.tournament()!.participants.map(p => p.id);
    return this.store.change('PUT', 'participants/order', {
      ids: ids.toSpliced(i, 1).toSpliced(i + by, 0, ids[i]),
    });
  }

  protected async editVenue(v?: Venue) {
    const input = await this.#dialogs.prompt<Omit<Venue, 'id'>>({
      title: v ? `Edit ${v.name}` : 'Add venue',
      action: v ? 'Save venue' : 'Add venue',
      fields: [
        {name: 'name', label: 'Name', value: v?.name, placeholder: 'YMCA Court A'},
        {
          name: 'description',
          label: 'Description',
          type: 'textarea',
          value: v?.description,
          placeholder: 'Address and directions',
          optional: true,
        },
      ],
    });
    if (input) await this.store.change(v ? 'PUT' : 'POST', v ? `venues/${v.id}` : 'venues', input);
  }
}
