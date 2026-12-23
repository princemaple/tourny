import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDropList,
  CdkDropListGroup,
} from '@angular/cdk/drag-drop';
import {Component, computed, inject, input} from '@angular/core';

import {groupSize} from '../../../shared/standings';
import type {Group, Place, Stage} from '../../../shared/types';
import {I18n} from '../i18n/i18n';
import {Dialogs} from '../ui/dialogs';
import {Icon} from '../ui/icon';
import {TournamentStore} from './store';

/** A participant, or a place in the stage before. */
type Member = {key: string; name: string; origin: string; id?: string; place?: Place};

@Component({
  selector: 'tn-groups-editor',
  imports: [CdkDropListGroup, CdkDropList, CdkDrag, CdkDragHandle, Icon],
  template: `
    <div cdkDropListGroup class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      @for (g of stage().groups; track g.id) {
        <section class="border-line flex flex-col border p-3">
          <header class="mb-2 flex items-center">
            <div class="flex-1">
              <h3>{{ t('group.title', {name: g.name}) }}</h3>
              <p class="text-soft text-sm">
                {{ t('group.through', {count: g.winnerCount, size: size(g)}) }}
              </p>
            </div>
            <button
              type="button"
              class="btn-icon"
              [attr.aria-label]="t('group.edit', {name: g.name})"
              (click)="edit(g)"
            >
              <tn-icon name="edit" />
            </button>
            <button
              type="button"
              class="btn-icon"
              [attr.aria-label]="t('group.remove', {name: g.name})"
              (click)="store.change('DELETE', path(g))"
            >
              <tn-icon name="close" />
            </button>
          </header>
          <ol
            cdkDropList
            class="min-h-10 flex-1"
            [cdkDropListData]="g"
            (cdkDropListDropped)="drop($event)"
          >
            @for (m of members(g); track m.key; let i = $index) {
              <li cdkDrag [cdkDragData]="m" class="flex min-h-9 items-center gap-2 bg-white">
                <span cdkDragHandle class="text-soft cursor-move" [title]="t('group.drag')">
                  <tn-icon name="grip" />
                </span>
                <span class="text-soft w-5 text-right text-sm tabular-nums">{{ i + 1 }}</span>
                <span class="min-w-0 flex-1 truncate" [title]="m.origin">
                  {{ m.name }}
                  @if (m.origin && m.origin !== m.name) {
                    <span class="text-soft text-sm">{{ m.origin }}</span>
                  }
                </span>
                <select
                  class="text-soft h-8 max-w-32 rounded-sm text-sm"
                  [attr.aria-label]="t('group.moveName', {name: m.name})"
                  (change)="moveTo(m, $any($event.target))"
                >
                  <option value="">{{ t('group.move') }}</option>
                  @if (i > 0) {
                    <option value="up">{{ t('group.up') }}</option>
                  }
                  @for (other of stage().groups; track other.id) {
                    @if (other.id !== g.id) {
                      <option [value]="other.id">{{ t('group.title', {name: other.name}) }}</option>
                    }
                  }
                  <option value="out">{{ t('group.out') }}</option>
                </select>
              </li>
            }
          </ol>
        </section>
      }
    </div>
    @if (stage().groups.length && unassigned().length) {
      <div class="mt-4">
        <h3>{{ t('group.unassigned') }}</h3>
        <ul class="mt-2 flex flex-wrap gap-2">
          @for (p of unassigned(); track p.key) {
            <li>
              <select
                class="input"
                [attr.aria-label]="t('group.addName', {name: p.name})"
                (change)="moveTo(p, $any($event.target))"
              >
                <option value="">{{ p.name }}</option>
                @for (g of stage().groups; track g.id) {
                  <option [value]="g.id">{{ t('group.addTo', {name: g.name}) }}</option>
                }
              </select>
            </li>
          }
        </ul>
      </div>
    }
  `,
})
export class GroupsEditor {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  readonly stage = input.required<Stage>();
  readonly isFirst = input.required<boolean>();
  protected readonly store = inject(TournamentStore);
  readonly #dialogs = inject(Dialogs);

  protected readonly size = groupSize;

  protected readonly unassigned = computed((): Member[] => {
    if (!this.isFirst()) {
      return this.store.placeChanges(this.stage()).missing.map(p => this.#fromPlace(p));
    }
    const placed = new Set(this.stage().groups.flatMap(g => g.participantIds));
    return this.store
      .tournament()!
      .participants.filter(p => !placed.has(p.id))
      .map(p => this.#fromId(p.id));
  });

  #fromId(id: string): Member {
    return {key: id, name: this.store.names().get(id) ?? '', origin: '', id};
  }

  #fromPlace(place: Place): Member {
    const {name, origin} = this.store.place(place);
    return {key: `${place.groupId} ${place.rank}`, name: name ?? origin, origin, place};
  }

  protected members(g: Group): Member[] {
    return g.places.length
      ? g.places.map(p => this.#fromPlace(p))
      : g.participantIds.map(id => this.#fromId(id));
  }

  protected readonly path = (g: Group) => `stages/${this.stage().id}/groups/${g.id}`;

  protected drop({
    previousContainer,
    container,
    item,
    currentIndex,
  }: CdkDragDrop<Group, Group, Member>) {
    if (
      previousContainer === container &&
      this.members(container.data)[currentIndex]?.key === item.data.key
    )
      return;
    void this.#place(item.data, container.data.id, currentIndex);
  }

  protected moveTo(m: Member, select: HTMLSelectElement) {
    const target = select.value;
    select.value = '';
    if (target === 'up') {
      const at = (g: Group) => this.members(g).findIndex(other => other.key === m.key);
      const current = this.stage().groups.find(g => at(g) >= 0)!;
      void this.#place(m, current.id, at(current) - 1);
    } else if (target) void this.#place(m, target === 'out' ? null : target, Infinity);
  }

  #place(m: Member, groupId: string | null, index: number) {
    const groups = this.stage().groups.map(g => {
      const members = this.members(g).filter(other => other.key !== m.key);
      if (g.id === groupId) members.splice(index, 0, m);
      return {
        id: g.id,
        participantIds: members.flatMap(({id}) => id ?? []),
        places: members.flatMap(({place}) => place ?? []),
      };
    });
    return this.store.change('PUT', `stages/${this.stage().id}/members`, {groups});
  }

  protected async edit(g: Group) {
    const input = await this.#dialogs.prompt<Pick<Group, 'name' | 'winnerCount'>>({
      title: this.t('group.edit', {name: g.name}),
      action: this.t('group.save'),
      fields: [
        {name: 'name', label: this.t('name'), value: g.name},
        {
          name: 'winnerCount',
          label: this.t('group.count'),
          type: 'number',
          value: g.winnerCount,
          min: 1,
          max: 256,
        },
      ],
    });
    if (input) await this.store.change('PUT', this.path(g), input);
  }
}
