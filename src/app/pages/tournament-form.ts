import {Component, effect, inject, input, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Router, RouterLink} from '@angular/router';

import type {StageInput, StageType, Tournament, TournamentInput} from '../../../shared/types';
import {Api} from '../api';
import {STAGE_TYPES} from '../format';
import {I18n} from '../i18n/i18n';
import {Dialogs} from '../ui/dialogs';
import {Icon} from '../ui/icon';
import {Toaster} from '../ui/toasts';

type StageRow = StageInput & {key: number};
type MetaRow = {key: number; label: string; value: string};

@Component({
  selector: 'tn-tournament-form',
  imports: [FormsModule, RouterLink, Icon],
  template: `
    @if (error(); as text) {
      <h1>{{ t('form.cantEdit') }}</h1>
      <p class="mt-4">{{ text }} <a class="link" routerLink="/">{{ t('yourTournaments') }}</a></p>
    } @else if (model(); as m) {
      <form #f="ngForm" class="mx-auto flex max-w-3xl flex-col gap-10" (ngSubmit)="save()">
        <h1>{{ t(id() ? 'form.edit' : 'newTournament') }}</h1>

        <section class="grid gap-4 sm:grid-cols-2">
          <label class="field sm:col-span-2">
            {{ t('name') }}
            <input class="input" name="name" required maxlength="200" [(ngModel)]="m.name" />
          </label>
          <label class="field">
            {{ t('form.first') }}
            <input class="input" type="date" name="startOn" [(ngModel)]="m.startOn" />
          </label>
          <label class="field">
            {{ t('form.last') }}
            <input
              class="input"
              type="date"
              name="endOn"
              [min]="m.startOn ?? ''"
              [(ngModel)]="m.endOn"
            />
          </label>
          <label class="field sm:col-span-2">
            {{ t('description') }}
            <textarea
              class="input"
              name="description"
              rows="5"
              [(ngModel)]="m.description"
            ></textarea>
          </label>
        </section>

        <section class="flex flex-col gap-4">
          <div>
            <h2>{{ t('stages') }}</h2>
            <p class="text-soft max-w-prose">
              {{ t('form.stagesHint') }}
            </p>
          </div>
          <ol class="flex flex-col gap-4">
            @for (
              s of stages();
              track s.key;
              let i = $index;
              let first = $first;
              let last = $last
            ) {
              <li class="border-court bg-court-wash border-l-4 p-4">
                <div class="mb-3 flex items-center">
                  <h3 class="flex-1">{{ t('form.stage', {n: i + 1}) }}</h3>
                  <button
                    type="button"
                    class="btn-icon"
                    [disabled]="first"
                    [attr.aria-label]="t('form.up', {n: i + 1})"
                    (click)="move(i, -1)"
                  >
                    <tn-icon name="up" />
                  </button>
                  <button
                    type="button"
                    class="btn-icon"
                    [disabled]="last"
                    [attr.aria-label]="t('form.down', {n: i + 1})"
                    (click)="move(i, 1)"
                  >
                    <tn-icon name="down" />
                  </button>
                  <button
                    type="button"
                    class="btn-icon"
                    [disabled]="first && last"
                    [attr.aria-label]="t('form.remove', {n: i + 1})"
                    (click)="remove(i)"
                  >
                    <tn-icon name="close" />
                  </button>
                </div>
                <div class="grid gap-4 sm:grid-cols-2">
                  <label class="field">
                    {{ t('name') }}
                    <input
                      class="input"
                      required
                      maxlength="100"
                      [placeholder]="t('form.stageName')"
                      [name]="'stage-name-' + s.key"
                      [(ngModel)]="s.name"
                    />
                  </label>
                  <label class="field">
                    {{ t('format') }}
                    <select class="input" [name]="'stage-type-' + s.key" [(ngModel)]="s.type">
                      @for (type of types; track type) {
                        <option [value]="type">{{ typeName(type) }}</option>
                      }
                    </select>
                  </label>
                  <label class="field">
                    {{ t('bestOf') }}
                    <input
                      class="input"
                      type="number"
                      required
                      min="1"
                      max="99"
                      [step]="s.type === 'round_robin' ? 1 : 2"
                      [name]="'stage-best-' + s.key"
                      [(ngModel)]="s.bestOf"
                    />
                    <small>{{ t('form.bestOfHint') }}</small>
                  </label>
                  <label class="field">
                    {{ t('form.through') }}
                    <input
                      class="input"
                      type="number"
                      required
                      min="1"
                      max="256"
                      [name]="'stage-win-' + s.key"
                      [(ngModel)]="s.winnerCount"
                    />
                    <small>{{ t('form.throughHint') }}</small>
                  </label>
                </div>
              </li>
            }
          </ol>
          <button type="button" class="btn self-start" (click)="addStage()">
            {{ t('form.addStage') }}
          </button>
        </section>

        <section class="flex flex-col gap-4">
          <div>
            <h2>{{ t('form.info') }}</h2>
            <p class="text-soft">{{ t('form.infoHint') }}</p>
          </div>
          @for (row of meta(); track row.key; let i = $index) {
            <div class="flex items-end gap-2">
              <label class="field flex-1">
                {{ t('form.label') }}
                <input
                  class="input"
                  required
                  maxlength="100"
                  [placeholder]="t('form.labelExample')"
                  [name]="'meta-label-' + row.key"
                  [(ngModel)]="row.label"
                />
              </label>
              <label class="field flex-2">
                {{ t('form.value') }}
                <input
                  class="input"
                  required
                  maxlength="1000"
                  [placeholder]="t('form.valueExample')"
                  [name]="'meta-value-' + row.key"
                  [(ngModel)]="row.value"
                />
              </label>
              <button
                type="button"
                class="btn-icon"
                [attr.aria-label]="t('form.removeInfo', {name: row.label || t('form.info')})"
                (click)="removeMeta(i)"
              >
                <tn-icon name="close" />
              </button>
            </div>
          }
          <button type="button" class="btn self-start" (click)="addMeta()">
            {{ t('form.addInfo') }}
          </button>
        </section>

        <div class="border-line flex flex-wrap gap-2 border-t pt-6">
          <button class="btn btn-main" [disabled]="f.invalid || api.busy()">
            {{ t(id() ? 'form.save' : 'form.create') }}
          </button>
          <a class="btn" [routerLink]="id() ? ['/tournaments', id()] : '/'">{{ t('cancel') }}</a>
          @if (id()) {
            <span class="flex-1"></span>
            <button type="button" class="btn btn-danger" (click)="deleteAll()">
              {{ t('form.delete') }}
            </button>
          }
        </div>
      </form>
    }
  `,
})
export class TournamentForm {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  readonly id = input<string>();

  protected readonly api = inject(Api);
  readonly #router = inject(Router);
  readonly #dialogs = inject(Dialogs);
  readonly #toaster = inject(Toaster);
  #key = 0;

  protected readonly types = STAGE_TYPES;
  protected readonly typeName = (type: StageType) => this.t(`type.${type}`);
  protected readonly error = signal<string | null>(null);
  protected readonly model = signal<Omit<TournamentInput, 'stages' | 'meta'> | null>(null);
  protected readonly stages = signal<StageRow[]>([]);
  protected readonly meta = signal<MetaRow[]>([]);

  constructor() {
    effect(() => void this.#load(this.id()));
  }

  async #load(id: string | undefined) {
    if (!id) {
      this.stages.set([this.#newStage()]);
      this.model.set({name: '', description: '', startOn: null, endOn: null});
      return;
    }
    try {
      const t = await this.api.get<Tournament>(`/tournaments/${id}`);
      if (!t.isOwner) return this.error.set(this.t('form.notOwner'));
      this.stages.set(
        t.stages.map(({id, name, type, bestOf, winnerCount}) => ({
          key: ++this.#key,
          id,
          name,
          type,
          bestOf,
          winnerCount,
        })),
      );
      this.meta.set(
        Object.entries(t.meta).map(([label, value]) => ({key: ++this.#key, label, value})),
      );
      this.model.set({
        name: t.name,
        description: t.description,
        startOn: t.startOn,
        endOn: t.endOn,
      });
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }

  #newStage(): StageRow {
    return {key: ++this.#key, name: '', type: 'round_robin', bestOf: 1, winnerCount: 1};
  }

  protected addStage() {
    this.stages.update(all => [...all, this.#newStage()]);
  }

  protected remove(i: number) {
    this.stages.update(all => all.toSpliced(i, 1));
  }

  protected move(i: number, by: number) {
    this.stages.update(all => all.toSpliced(i, 1).toSpliced(i + by, 0, all[i]));
  }

  protected addMeta() {
    this.meta.update(all => [...all, {key: ++this.#key, label: '', value: ''}]);
  }

  protected removeMeta(i: number) {
    this.meta.update(all => all.toSpliced(i, 1));
  }

  protected async save() {
    const body: TournamentInput = {
      ...this.model()!,
      stages: this.stages().map(({id, name, type, bestOf, winnerCount}) => ({
        id,
        name,
        type,
        bestOf,
        winnerCount,
      })),
      meta: Object.fromEntries(this.meta().map(r => [r.label.trim(), r.value])),
    };
    const id = this.id();
    const saved = id
      ? await this.api.change<Tournament>('PUT', `/tournaments/${id}`, body)
      : await this.api.change<Tournament>('POST', '/tournaments', body);
    if (saved) await this.#router.navigate(['/tournaments', saved.id]);
  }

  protected async deleteAll() {
    const sure = await this.#dialogs.confirm({
      title: this.t('form.deleteTitle', {name: this.model()!.name}),
      text: this.t('form.deleteText'),
      action: this.t('form.delete'),
      danger: true,
    });
    if (sure && (await this.api.change('DELETE', `/tournaments/${this.id()}`))) {
      this.#toaster.show(this.t('form.deleted'));
      await this.#router.navigateByUrl('/');
    }
  }
}
