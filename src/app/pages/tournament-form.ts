import {Component, effect, inject, input, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Router, RouterLink} from '@angular/router';

import type {StageInput, Tournament, TournamentInput} from '../../../shared/types';
import {Api} from '../api';
import {STAGE_TYPES} from '../format';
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
      <h1>Can't edit this tournament</h1>
      <p class="mt-4">{{ text }} <a class="link" routerLink="/">Your tournaments</a></p>
    } @else if (model(); as m) {
      <form #f="ngForm" class="mx-auto flex max-w-3xl flex-col gap-10" (ngSubmit)="save()">
        <h1>{{ id() ? 'Edit tournament' : 'New tournament' }}</h1>

        <section class="grid gap-4 sm:grid-cols-2">
          <label class="field sm:col-span-2">
            Name
            <input class="input" name="name" required maxlength="200" [(ngModel)]="m.name" />
          </label>
          <label class="field">
            First day
            <input class="input" type="date" name="startOn" [(ngModel)]="m.startOn" />
          </label>
          <label class="field">
            Last day
            <input
              class="input"
              type="date"
              name="endOn"
              [min]="m.startOn ?? ''"
              [(ngModel)]="m.endOn"
            />
          </label>
          <label class="field sm:col-span-2">
            Description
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
            <h2>Stages</h2>
            <p class="text-soft max-w-prose">
              Played in this order. Those who go through one stage are dealt into the next.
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
                  <h3 class="flex-1">Stage {{ i + 1 }}</h3>
                  <button
                    type="button"
                    class="btn-icon"
                    [disabled]="first"
                    [attr.aria-label]="'Move stage ' + (i + 1) + ' up'"
                    (click)="move(i, -1)"
                  >
                    <tn-icon name="up" />
                  </button>
                  <button
                    type="button"
                    class="btn-icon"
                    [disabled]="last"
                    [attr.aria-label]="'Move stage ' + (i + 1) + ' down'"
                    (click)="move(i, 1)"
                  >
                    <tn-icon name="down" />
                  </button>
                  <button
                    type="button"
                    class="btn-icon"
                    [disabled]="first && last"
                    [attr.aria-label]="'Remove stage ' + (i + 1)"
                    (click)="remove(i)"
                  >
                    <tn-icon name="close" />
                  </button>
                </div>
                <div class="grid gap-4 sm:grid-cols-2">
                  <label class="field">
                    Name
                    <input
                      class="input"
                      required
                      maxlength="100"
                      placeholder="Group stage"
                      [name]="'stage-name-' + s.key"
                      [(ngModel)]="s.name"
                    />
                  </label>
                  <label class="field">
                    Format
                    <select class="input" [name]="'stage-type-' + s.key" [(ngModel)]="s.type">
                      @for (type of types; track type[0]) {
                        <option [value]="type[0]">{{ type[1] }}</option>
                      }
                    </select>
                  </label>
                  <label class="field">
                    Best of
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
                    <small>Games per match. You can change it for a single match later.</small>
                  </label>
                  <label class="field">
                    Go through per group
                    <input
                      class="input"
                      type="number"
                      required
                      min="1"
                      max="256"
                      [name]="'stage-win-' + s.key"
                      [(ngModel)]="s.winnerCount"
                    />
                    <small>For new groups. You can change it for each group later.</small>
                  </label>
                </div>
              </li>
            }
          </ol>
          <button type="button" class="btn self-start" (click)="addStage()">Add stage</button>
        </section>

        <section class="flex flex-col gap-4">
          <div>
            <h2>Extra info</h2>
            <p class="text-soft">Anything participants should know, such as fees or contacts.</p>
          </div>
          @for (row of meta(); track row.key; let i = $index) {
            <div class="flex items-end gap-2">
              <label class="field flex-1">
                Label
                <input
                  class="input"
                  required
                  maxlength="100"
                  placeholder="Entry fee"
                  [name]="'meta-label-' + row.key"
                  [(ngModel)]="row.label"
                />
              </label>
              <label class="field flex-2">
                Value
                <input
                  class="input"
                  required
                  maxlength="1000"
                  placeholder="$20 per team"
                  [name]="'meta-value-' + row.key"
                  [(ngModel)]="row.value"
                />
              </label>
              <button
                type="button"
                class="btn-icon"
                [attr.aria-label]="'Remove ' + (row.label || 'info')"
                (click)="removeMeta(i)"
              >
                <tn-icon name="close" />
              </button>
            </div>
          }
          <button type="button" class="btn self-start" (click)="addMeta()">Add info</button>
        </section>

        <div class="border-line flex flex-wrap gap-2 border-t pt-6">
          <button class="btn btn-main" [disabled]="f.invalid || api.busy()">
            {{ id() ? 'Save changes' : 'Create tournament' }}
          </button>
          <a class="btn" [routerLink]="id() ? ['/tournaments', id()] : '/'">Cancel</a>
          @if (id()) {
            <span class="flex-1"></span>
            <button type="button" class="btn btn-danger" (click)="deleteAll()">
              Delete tournament
            </button>
          }
        </div>
      </form>
    }
  `,
})
export class TournamentForm {
  readonly id = input<string>();

  protected readonly api = inject(Api);
  readonly #router = inject(Router);
  readonly #dialogs = inject(Dialogs);
  readonly #toaster = inject(Toaster);
  #key = 0;

  protected readonly types = Object.entries(STAGE_TYPES);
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
      if (!t.isOwner) return this.error.set('Only its organiser can edit it.');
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
      title: `Delete ${this.model()!.name}?`,
      text: 'This deletes the tournament with all its participants, matches and results. You cannot undo it.',
      action: 'Delete tournament',
      danger: true,
    });
    if (sure && (await this.api.change('DELETE', `/tournaments/${this.id()}`))) {
      this.#toaster.show('Tournament deleted');
      await this.#router.navigateByUrl('/');
    }
  }
}
