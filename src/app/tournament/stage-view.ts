import {Component, computed, inject, input} from '@angular/core';

import {isComplete} from '../../../shared/results';
import {groupSize, placing} from '../../../shared/standings';
import type {Group, Match, Stage} from '../../../shared/types';
import {Api} from '../api';
import {I18n} from '../i18n/i18n';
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
              {{ t('stage.schedule') }}
            </button>
          } @else if (hasMembers()) {
            <button type="button" class="btn btn-main" [disabled]="api.busy()" (click)="draw()">
              {{ t('stage.draw') }}
            </button>
          }
        }
        @if (exports() && stage().matches.length) {
          <button type="button" class="btn" (click)="copy()">{{ t('stage.copy') }}</button>
          <button type="button" class="btn" (click)="csv()">{{ t('stage.csv') }}</button>
        }
      </div>
    </div>

    @if (store.canEdit()) {
      <details class="border-line border-y py-3" [open]="!stage().matches.length || !!outdated()">
        <summary class="font-sign text-xl font-semibold">{{ t('stage.seeding') }}</summary>
        <div class="mt-4 flex flex-col gap-4">
          @if (!stage().groups.length) {
            <p class="note">{{ fillHint() }} {{ t('stage.groupsHint') }}</p>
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
              {{ t('stage.addGroup') }}
            </button>
            <button
              type="button"
              class="btn"
              [class.btn-main]="!hasMembers()"
              [disabled]="api.busy()"
              (click)="store.change('POST', path('fill'))"
            >
              {{ fillLabel() }}
            </button>
            @if (stage().matches.length) {
              <button type="button" class="btn" [disabled]="api.busy()" (click)="draw()">
                {{ t('stage.redraw') }}
              </button>
              <button
                type="button"
                class="btn btn-danger"
                [disabled]="api.busy()"
                (click)="clear()"
              >
                {{ t('stage.clear') }}
              </button>
            }
          </div>
        </div>
      </details>
    } @else if (!stage().matches.length) {
      <p class="note">{{ t('stage.undrawn') }}</p>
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
            <h3 class="text-2xl">{{ t('group.title', {name: g.group.name}) }}</h3>
          }
          @if (g.through; as ids) {
            <p class="text-lg">
              <span class="border-ball border-l-6 pl-2 font-semibold">
                {{
                  t(next() ? 'stage.through' : ids.length > 1 ? 'stage.top' : 'stage.wins', {
                    names: nameList(ids),
                    count: ids.length,
                  })
                }}
              </span>
            </p>
          }
          @if (stage().type === 'round_robin') {
            <tn-standings-table class="max-w-4xl" [group]="g.group" [matches]="g.matches" />
            <div class="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-x-4 gap-y-6">
              @for (round of g.rounds; track $index) {
                <section class="flex flex-col gap-2">
                  <h4 class="font-medium">{{ t('stage.round', {n: $index + 1}) }}</h4>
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
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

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
    const type = this.t(`type.${s.type}`);
    const count = s.matches.length;
    return count ? `${type}, ${this.t('count.matches', {count})}` : type;
  });

  protected readonly fillLabel = computed(() => {
    const previous = this.previous();
    return previous ? this.t('stage.fillFrom', {stage: previous.name}) : this.t('stage.fillAll');
  });

  protected readonly fillHint = computed(() => {
    const previous = this.previous();
    return previous
      ? this.t('stage.fillHintFrom', {stage: previous.name})
      : this.t('stage.fillHint');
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
    const list = this.i18n.list(new Set(extra.map(p => this.store.place(p).origin)));
    return this.t('stage.outdated', {list, button: this.fillLabel()});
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
    this.i18n.list(ids.map(id => this.store.names().get(id) ?? ''));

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
      await navigator.clipboard.writeText(toTable(this.stage(), this.store, this.t));
      this.#toaster.show(this.t('stage.copied'));
    } catch {
      this.#toaster.show(this.t('stage.cantCopy'), true);
    }
  }

  protected csv() {
    const name = `${this.store.tournament()!.name} - ${this.stage().name}`;
    download(`${name.replace(/[\\/:*?"<>|]/g, ' ')}.csv`, toCsv(this.stage(), this.store, this.t));
  }
}
