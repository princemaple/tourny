import {Component, computed, inject, input} from '@angular/core';

import {isComplete} from '../../../shared/results';
import {groupSize, placing} from '../../../shared/standings';
import type {Group, Match, Stage} from '../../../shared/types';
import {Api} from '../api';
import {plural, STAGE_TYPES} from '../format';
import {Dialogs} from '../ui/dialogs';
import {Toaster} from '../ui/toasts';
import {Bracket} from './bracket';
import {download, toCsv, toTable} from './export';
import {GroupsEditor} from './groups-editor';
import {MatchCard} from './match-card';
import {ScheduleDialog, ScheduleDialogData} from './schedule-dialog';
import {StandingsTable} from './standings-table';
import {TournamentStore} from './store';

type GroupView = {group: Group; matches: Match[]; rounds: Match[][]; through: string[] | null};

@Component({
  selector: 'tn-stage-view',
  imports: [Bracket, StandingsTable, GroupsEditor, MatchCard],
  host: {class: 'flex flex-col gap-8'},
  template: `
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2>{{ stage().name }}</h2>
        <p class="text-soft">{{ summary() }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        @if (store.canEdit()) {
          @if (stage().matches.length) {
            <button type="button" class="btn btn-main" (click)="openSchedule()">
              Schedule matches
            </button>
          } @else if (hasMembers()) {
            <button type="button" class="btn btn-main" [disabled]="api.busy()" (click)="draw()">
              Draw matches
            </button>
          }
        }
        @if (exports() && stage().matches.length) {
          <button type="button" class="btn" (click)="copy()">Copy for spreadsheet</button>
          <button type="button" class="btn" (click)="csv()">Download CSV</button>
        }
      </div>
    </div>

    @if (store.canEdit()) {
      <details class="border-line border-y py-3" [open]="!stage().matches.length || !!outdated()">
        <summary class="font-sign text-xl font-semibold">Groups and seeding</summary>
        <div class="mt-4 flex flex-col gap-4">
          @if (!stage().groups.length) {
            <p class="note">{{ fillHint() }} Add groups first if you want more than one.</p>
          }
          @if (outdated(); as text) {
            <p class="text-fault font-medium" role="status">{{ text }}</p>
          }
          <tn-groups-editor [stage]="stage()" [isFirst]="!previous()" />
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              class="btn"
              [disabled]="api.busy()"
              (click)="store.change('POST', path('groups'))"
            >
              Add group
            </button>
            <button
              type="button"
              class="btn"
              [class.btn-main]="!hasMembers()"
              [disabled]="api.busy()"
              (click)="store.change('POST', path('fill'))"
            >
              {{ previous() ? 'Fill from ' + previous()!.name : 'Fill with all participants' }}
            </button>
            @if (stage().matches.length) {
              <button type="button" class="btn" [disabled]="api.busy()" (click)="draw()">
                Draw matches again
              </button>
              <button
                type="button"
                class="btn btn-danger"
                [disabled]="api.busy()"
                (click)="clear()"
              >
                Clear matches
              </button>
            }
          </div>
        </div>
      </details>
    } @else if (!stage().matches.length) {
      <p class="note">The matches for this stage haven't been drawn yet.</p>
    }

    <div
      [class]="
        pairs()
          ? 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,20.5rem),1fr))] gap-6'
          : 'flex flex-col gap-8'
      "
    >
      @for (g of groups(); track g.group.id) {
        <section class="flex flex-col gap-4">
          @if (groups().length > 1) {
            <h3 class="text-2xl">Group {{ g.group.name }}</h3>
          }
          @if (g.through; as ids) {
            <p class="text-lg">
              <span class="border-ball border-l-6 pl-2 font-semibold">{{ nameList(ids) }}</span>
              {{
                next()
                  ? ids.length === 1
                    ? 'goes through'
                    : 'go through'
                  : ids.length === 1
                    ? 'wins'
                    : 'finish on top'
              }}
            </p>
          }
          @if (stage().type === 'round_robin') {
            <tn-standings-table class="max-w-4xl" [group]="g.group" [matches]="g.matches" />
            <div class="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-x-4 gap-y-6">
              @for (round of g.rounds; track $index) {
                <section class="flex flex-col gap-2">
                  <h4 class="font-medium">Round {{ $index + 1 }}</h4>
                  @for (m of round; track m.id) {
                    <tn-match-card [match]="m" [stage]="stage()" />
                  }
                </section>
              }
            </div>
          } @else {
            <tn-bracket [stage]="stage()" [matches]="g.matches" />
          }
        </section>
      }
    </div>
  `,
})
export class StageView {
  readonly stage = input.required<Stage>();
  readonly exports = input(true);
  protected readonly store = inject(TournamentStore);
  protected readonly api = inject(Api);
  readonly #dialogs = inject(Dialogs);
  readonly #toaster = inject(Toaster);

  readonly #index = computed(() =>
    this.store.tournament()!.stages.findIndex(s => s.id === this.stage().id),
  );
  protected readonly previous = computed(() => this.store.tournament()!.stages[this.#index() - 1]);
  protected readonly next = computed(() => this.store.tournament()!.stages[this.#index() + 1]);
  protected readonly hasMembers = computed(() => this.stage().groups.some(g => groupSize(g) > 0));

  protected readonly summary = computed(() => {
    const s = this.stage();
    const count = s.matches.length ? `, ${plural(s.matches.length, 'match', 'matches')}` : '';
    return `${STAGE_TYPES[s.type]}${count}`;
  });

  protected readonly fillHint = computed(() => {
    const previous = this.previous();
    return previous
      ? `Fill this stage with the places that go through from ${previous.name}. You can draw and schedule it now, and the names appear as ${previous.name} is played.`
      : 'Fill this stage with your participants, in their seeding order.';
  });

  /** Knockouts of one match each, which fit side by side. */
  protected readonly pairs = computed(() => {
    const {type, groups} = this.stage();
    return type === 'elimination' && groups.length > 1 && groups.every(g => groupSize(g) <= 2);
  });

  /** The stage before was rearranged after this one was filled. */
  protected readonly outdated = computed(() => {
    const {extra} = this.store.placeChanges(this.stage());
    if (!extra.length) return null;
    const list = new Intl.ListFormat('en').format(
      new Set(extra.map(p => this.store.place(p).origin)),
    );
    const source = this.previous()
      ? `Fill from ${this.previous()!.name}`
      : 'Fill with all participants';
    return `No longer going through: ${list}. Use “${source}” to update this stage.`;
  });

  protected readonly groups = computed((): GroupView[] => {
    const s = this.stage();
    return s.groups
      .map(group => {
        const matches = s.matches.filter(m => m.groupId === group.id);
        const rounds = Object.values(Object.groupBy(matches, m => m.round)) as Match[][];
        const through = isComplete(matches, s.type)
          ? placing(group, s.matches, s.type).slice(0, group.winnerCount)
          : null;
        return {group, matches, rounds, through};
      })
      .filter(g => g.matches.length);
  });

  protected readonly path = (action: string) => `stages/${this.stage().id}/${action}`;
  protected readonly nameList = (ids: string[]) =>
    new Intl.ListFormat('en').format(ids.map(id => this.store.names().get(id) ?? ''));

  protected draw() {
    return this.store.change('POST', this.path('matches'));
  }

  protected clear() {
    return this.store.change('DELETE', this.path('matches'));
  }

  protected openSchedule() {
    void this.#dialogs.open<void, ScheduleDialogData>(
      ScheduleDialog,
      {stage: this.stage(), store: this.store},
      '68rem',
    );
  }

  protected async copy() {
    try {
      await navigator.clipboard.writeText(toTable(this.stage(), this.store));
      this.#toaster.show('Copied. Paste it into a spreadsheet.');
    } catch {
      this.#toaster.show("Your browser didn't allow copying. Download the CSV instead.", true);
    }
  }

  protected csv() {
    const name = `${this.store.tournament()!.name} - ${this.stage().name}`;
    download(`${name.replace(/[\\/:*?"<>|]/g, ' ')}.csv`, toCsv(this.stage(), this.store));
  }
}
