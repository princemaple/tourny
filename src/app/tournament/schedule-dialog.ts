import {DIALOG_DATA, DialogRef} from '@angular/cdk/dialog';
import {CdkDrag, CdkDragDrop, CdkDropList, moveItemInArray} from '@angular/cdk/drag-drop';
import {Component, computed, inject, signal} from '@angular/core';
import {FormsModule, NgForm} from '@angular/forms';

import {hasResult} from '../../../shared/results';
import {clashes, schedule} from '../../../shared/schedule';
import type {Match, ScheduleInput, ScheduleRule, SlotRule, Stage} from '../../../shared/types';
import {Api} from '../api';
import {timeRange} from '../format';
import {I18n} from '../i18n/i18n';
import {Icon} from '../ui/icon';
import type {TournamentStore} from './store';

export type ScheduleDialogData = {stage: Stage; store: TournamentStore};

@Component({
  selector: 'tn-schedule-dialog',
  imports: [FormsModule, CdkDropList, CdkDrag, Icon],
  template: `
    <div class="flex flex-col gap-6 p-6">
      <h2 id="dialog-title">{{ t('plan.title', {stage: data.stage.name}) }}</h2>
      <div class="grid gap-8 lg:grid-cols-2">
        <div class="flex flex-col gap-6">
          <section>
            <h3 class="mb-2">{{ t('plan.sessions') }}</h3>
            <ul class="divide-line border-line divide-y border-y">
              @for (r of rules(); track r; let i = $index) {
                <li class="flex items-start gap-2 py-2">
                  <p class="flex-1">{{ describe(r) }}</p>
                  <button
                    type="button"
                    class="btn-icon"
                    [attr.aria-label]="t('plan.remove', {session: describe(r)})"
                    (click)="removeRule(i)"
                  >
                    <tn-icon name="close" />
                  </button>
                </li>
              } @empty {
                <li class="text-soft py-3">
                  {{ t('plan.empty') }}
                </li>
              }
            </ul>
          </section>

          <form #f="ngForm" class="grid grid-cols-2 gap-3" (ngSubmit)="addSession(f)">
            @if (venues.length) {
              <fieldset class="col-span-2">
                <legend class="mb-1 text-sm font-medium">{{ t('venues') }}</legend>
                <div class="flex flex-wrap gap-x-4 gap-y-1">
                  @for (v of venues; track v.id) {
                    <label class="flex min-h-8 items-center gap-2">
                      <input
                        type="checkbox"
                        class="accent-court size-4"
                        [name]="'venue-' + v.id"
                        [checked]="picked().has(v.id)"
                        (change)="toggleVenue(v.id)"
                      />
                      {{ v.name }}
                    </label>
                  }
                </div>
              </fieldset>
            } @else {
              <p class="text-soft col-span-2 text-sm">
                {{ t('plan.noVenues') }}
              </p>
            }
            <label class="field">
              {{ t('plan.date') }}
              <input class="input" type="date" name="startOn" required [(ngModel)]="form.startOn" />
            </label>
            <span></span>
            <label class="field">
              {{ t('plan.first') }}
              <input class="input" type="time" name="startAt" required [(ngModel)]="form.startAt" />
            </label>
            <label class="field">
              {{ t('plan.finish') }}
              <input class="input" type="time" name="endAt" [(ngModel)]="form.endAt" />
            </label>
            <label class="field">
              {{ t('plan.length') }}
              <input
                class="input"
                type="number"
                name="duration"
                min="1"
                max="1440"
                [(ngModel)]="form.duration"
              />
            </label>
            <label class="field">
              {{ t('plan.break') }}
              <input
                class="input"
                type="number"
                name="gap"
                min="0"
                max="1440"
                [(ngModel)]="form.gap"
              />
            </label>
            <label class="field">
              {{ t('plan.repeat') }}
              <input
                class="input"
                type="number"
                name="repeatDays"
                min="1"
                max="365"
                [placeholder]="t('plan.noRepeat')"
                [(ngModel)]="form.repeatDays"
              />
            </label>
            @if (form.repeatDays) {
              <label class="field">
                {{ t('plan.until') }}
                <input
                  class="input"
                  type="date"
                  name="endOn"
                  [min]="form.startOn"
                  [(ngModel)]="form.endOn"
                />
              </label>
            }
            <button class="btn col-span-2 justify-self-start" [disabled]="f.invalid">
              {{ t('plan.addSession') }}
            </button>
          </form>

          <form
            #x="ngForm"
            class="border-line grid grid-cols-2 gap-3 border-t pt-4"
            (ngSubmit)="addDaysOff(x)"
          >
            <label class="field">
              {{ t('plan.offFrom') }}
              <input class="input" type="date" name="startOn" required ngModel #from="ngModel" />
            </label>
            <label class="field">
              {{ t('plan.offTo') }}
              <input class="input" type="date" name="endOn" required ngModel [min]="from.value" />
            </label>
            <button class="btn col-span-2 justify-self-start" [disabled]="x.invalid">
              {{ t('plan.addOff') }}
            </button>
          </form>
        </div>

        <section>
          <h3>{{ t('plan.matches') }}</h3>
          <p class="text-soft mb-2 text-sm">
            {{ t('plan.drag') }}
            @if (played.length) {
              {{ t('plan.kept', {count: played.length}) }}
            }
          </p>
          @if (unplaced(); as n) {
            <p class="text-fault mb-2 font-medium" role="status">
              {{ t('plan.unplaced', {count: n}) }}
            </p>
          }
          <ol
            cdkDropList
            class="divide-line border-line max-h-[60dvh] divide-y overflow-auto border-y"
            (cdkDropListDropped)="reorder($event)"
          >
            @for (m of preview(); track m.id) {
              <li cdkDrag class="flex cursor-move gap-3 bg-white px-1 py-1.5">
                <span class="text-soft w-6 text-right text-sm">{{ m.seq }}</span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate">{{ title(m) }}</span>
                  <span
                    class="block text-sm"
                    [class]="clashing().has(m.id) ? 'text-fault' : 'text-soft'"
                    >{{ when(m) }}</span
                  >
                </span>
              </li>
            }
          </ol>
        </section>
      </div>
      <div class="flex justify-end gap-2">
        <button type="button" class="btn" (click)="ref.close()">{{ t('cancel') }}</button>
        <button type="button" class="btn btn-main" [disabled]="api.busy()" (click)="save()">
          {{ t('plan.save') }}
        </button>
      </div>
    </div>
  `,
})
export class ScheduleDialog {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  protected readonly data = inject<ScheduleDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<void>>(DialogRef);
  protected readonly api = inject(Api);
  readonly #store = this.data.store;

  protected readonly venues = this.#store.tournament()!.venues;
  protected readonly picked = signal(new Set(this.venues.map(v => v.id)));
  protected readonly played = this.data.stage.matches.filter(hasResult);
  readonly #others = [
    ...this.#store.matches().filter(m => !this.data.stage.matches.includes(m)),
    ...this.played,
  ];

  protected readonly rules = signal<ScheduleRule[]>(this.data.stage.rules);
  readonly #touched = signal(false);
  readonly #order = signal(this.#inPlayingOrder());
  protected readonly preview = computed(() =>
    // Leave times that were set by hand alone until the sessions or the order change.
    this.#touched() ? schedule(this.#order(), this.rules(), this.#others) : this.#order(),
  );
  protected readonly unplaced = computed(() =>
    this.#touched() && this.rules().length ? this.preview().filter(m => !m.startAt).length : 0,
  );
  protected readonly clashing = computed(() => clashes([...this.preview(), ...this.#others]));

  protected form = this.#blankSession();

  /** Round by round across groups, so that every group moves along together. */
  #inPlayingOrder(): Match[] {
    const open = this.data.stage.matches.filter(m => !hasResult(m));
    return this.data.stage.type === 'round_robin'
      ? open.sort((a, b) => a.round - b.round || a.position - b.position)
      : open.sort((a, b) => a.seq - b.seq);
  }

  #blankSession() {
    const last = this.data.stage.rules.filter(r => r.type === 'include').at(-1);
    return {
      startOn: this.#store.tournament()!.startOn ?? '',
      startAt: last?.startAt ?? '09:00',
      endAt: last?.endAt ?? '18:00',
      duration: (last ? last.duration : 60) as number | null,
      gap: (last ? last.gap : 0) as number | null,
      repeatDays: null as number | null,
      endOn: this.#store.tournament()!.endOn ?? '',
    };
  }

  protected toggleVenue(id: string) {
    this.picked.update(old => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected addSession(f: NgForm) {
    if (f.invalid) return;
    const {startOn, startAt, endAt, duration, gap, repeatDays, endOn} = this.form;
    const rule: SlotRule = {
      type: 'include',
      venueIds: this.venues.filter(v => this.picked().has(v.id)).map(v => v.id),
      startOn,
      startAt,
      endAt: endAt || null,
      duration: duration || null,
      gap: gap || null,
      repeatDays: repeatDays || null,
      endOn: (repeatDays && endOn) || null,
    };
    this.#setRules([...this.rules(), rule]);
  }

  protected addDaysOff(f: NgForm) {
    const {startOn, endOn} = f.value;
    this.#setRules([...this.rules(), {type: 'exclude', startOn, endOn}]);
    f.resetForm();
  }

  protected removeRule(i: number) {
    this.#setRules(this.rules().toSpliced(i, 1));
  }

  #setRules(rules: ScheduleRule[]) {
    this.rules.set(rules);
    this.#touched.set(true);
  }

  protected reorder(e: CdkDragDrop<unknown>) {
    const next = [...this.#order()];
    moveItemInArray(next, e.previousIndex, e.currentIndex);
    this.#order.set(next);
    if (this.rules().length) this.#touched.set(true);
  }

  protected describe(r: ScheduleRule): string {
    const {t, i18n} = this;
    const start = i18n.day(r.startOn);
    if (r.type === 'exclude') {
      return r.startOn === r.endOn
        ? t('plan.off', {day: start})
        : t('plan.offRange', {start, end: i18n.day(r.endOn)});
    }
    const parts = [
      start,
      r.endAt ? `${r.startAt}–${r.endAt}` : t('plan.onwards', {start: r.startAt}),
      r.duration && t('plan.each', {count: r.duration}),
      r.gap && t('plan.between', {count: r.gap}),
      r.repeatDays && t('plan.every', {count: r.repeatDays}),
      r.repeatDays && r.endOn && t('plan.last', {day: i18n.day(r.endOn)}),
      ...r.venueIds.map(id => this.#store.venues().get(id)),
    ];
    return parts.filter(Boolean).join(', ');
  }

  protected title(m: Match) {
    const siblings = this.data.stage.matches.filter(s => s.groupId === m.groupId);
    const [l, r] = (['left', 'right'] as const).map(
      side => this.#store.slot(m, side, siblings).name,
    );
    const group = this.data.stage.groups.find(g => g.id === m.groupId)!;
    const title = this.t('match.versus', {left: l, right: r});
    return this.data.stage.groups.length > 1 ? `${title} (${group.name})` : title;
  }

  protected when(m: Match) {
    if (!m.startAt) return this.t('plan.noTime');
    const venue = m.venueId && this.#store.venues().get(m.venueId);
    return `${this.i18n.day(m.startAt)},  ${timeRange(m.startAt, m.endAt)}${venue ? `, ${venue}` : ''}`;
  }

  protected async save() {
    const known = new Set(this.venues.map(v => v.id));
    const body: ScheduleInput = {
      rules: this.rules().map(r =>
        r.type === 'include' ? {...r, venueIds: r.venueIds.filter(id => known.has(id))} : r,
      ),
      slots: this.preview().map(({id, startAt, endAt, venueId}) => ({
        id,
        startAt,
        endAt,
        venueId: venueId && known.has(venueId) ? venueId : null,
      })),
    };
    if (await this.#store.change('PUT', `stages/${this.data.stage.id}/schedule`, body)) {
      this.ref.close();
    }
  }
}
