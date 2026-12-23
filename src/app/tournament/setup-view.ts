import {Component, inject} from '@angular/core';

import type {Participant, Venue} from '../../../shared/types';
import {I18n} from '../i18n/i18n';
import {Dialogs} from '../ui/dialogs';
import {Icon} from '../ui/icon';
import {TournamentStore} from './store';

@Component({
  selector: 'tn-setup-view',
  imports: [Icon],
  host: {class: 'grid items-start gap-10 lg:grid-cols-[2fr_1fr]'},
  template: `
    @let item = store.tournament()!;
    <section>
      <div class="mb-3 flex flex-wrap items-end justify-between gap-2">
        <h2>{{ t('participants') }}</h2>
        @if (store.canEdit()) {
          <button
            type="button"
            class="btn"
            [class.btn-main]="!item.participants.length"
            (click)="addParticipants()"
          >
            {{ t('setup.add') }}
          </button>
        }
      </div>
      <ol class="border-line border-y sm:columns-2 sm:gap-8">
        @for (
          p of item.participants;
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
                [attr.aria-label]="t('setup.higher', {name: p.name})"
                (click)="move(i, -1)"
              >
                <tn-icon name="up" />
              </button>
              <button
                type="button"
                class="btn-icon"
                [disabled]="last"
                [attr.aria-label]="t('setup.lower', {name: p.name})"
                (click)="move(i, 1)"
              >
                <tn-icon name="down" />
              </button>
              <button
                type="button"
                class="btn-icon"
                [attr.aria-label]="t('setup.rename', {name: p.name})"
                (click)="rename(p)"
              >
                <tn-icon name="edit" />
              </button>
              <button
                type="button"
                class="btn-icon"
                [attr.aria-label]="t('setup.remove', {name: p.name})"
                (click)="store.change('DELETE', 'participants/' + p.id)"
              >
                <tn-icon name="close" />
              </button>
            }
          </li>
        } @empty {
          <li class="text-soft py-4">
            {{ t(store.canEdit() ? 'setup.empty' : 'setup.emptyGuest') }}
          </li>
        }
      </ol>
    </section>

    <section>
      <div class="mb-3 flex flex-wrap items-end justify-between gap-2">
        <h2>{{ t('venues') }}</h2>
        @if (store.canEdit()) {
          <button type="button" class="btn" (click)="editVenue()">{{ t('setup.addVenue') }}</button>
        }
      </div>
      <ul class="divide-line border-line divide-y border-y">
        @for (v of item.venues; track v.id) {
          <li class="flex items-start gap-1 py-2">
            <div class="min-w-0 flex-1">
              <p class="font-medium">{{ v.name }}</p>
              <p class="text-soft text-sm whitespace-pre-line">{{ v.description }}</p>
            </div>
            @if (store.canEdit()) {
              <button
                type="button"
                class="btn-icon"
                [attr.aria-label]="t('setup.editName', {name: v.name})"
                (click)="editVenue(v)"
              >
                <tn-icon name="edit" />
              </button>
              <button
                type="button"
                class="btn-icon"
                [attr.aria-label]="t('setup.remove', {name: v.name})"
                (click)="store.change('DELETE', 'venues/' + v.id)"
              >
                <tn-icon name="close" />
              </button>
            }
          </li>
        } @empty {
          <li class="text-soft py-4">
            {{ t(store.canEdit() ? 'setup.noVenues' : 'setup.noVenuesGuest') }}
          </li>
        }
      </ul>
    </section>
  `,
})
export class SetupView {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  protected readonly store = inject(TournamentStore);
  readonly #dialogs = inject(Dialogs);

  protected async addParticipants() {
    const input = await this.#dialogs.prompt<{names: string}>({
      title: this.t('setup.add'),
      action: this.t('setup.add'),
      fields: [
        {
          name: 'names',
          label: this.t('setup.names'),
          type: 'textarea',
          placeholder: this.t('setup.namesExample'),
          hint: this.t('setup.namesHint'),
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
      title: this.t('setup.rename', {name: p.name}),
      action: this.t('setup.saveName'),
      fields: [{name: 'name', label: this.t('name'), value: p.name}],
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
      title: v ? this.t('setup.editName', {name: v.name}) : this.t('setup.addVenue'),
      action: this.t(v ? 'setup.saveVenue' : 'setup.addVenue'),
      fields: [
        {
          name: 'name',
          label: this.t('name'),
          value: v?.name,
          placeholder: this.t('setup.venueExample'),
        },
        {
          name: 'description',
          label: this.t('description'),
          type: 'textarea',
          value: v?.description,
          placeholder: this.t('setup.venueHint'),
          optional: true,
        },
      ],
    });
    if (input) await this.store.change(v ? 'PUT' : 'POST', v ? `venues/${v.id}` : 'venues', input);
  }
}
