import {DIALOG_DATA, DialogRef} from '@angular/cdk/dialog';
import {Component, computed, inject, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';

import {outcome, scoreError} from '../../../shared/results';
import type {Game, Match, MatchInput, Side, Stage} from '../../../shared/types';
import {Api} from '../api';
import {Icon} from '../ui/icon';
import type {TournamentStore} from './store';

export type MatchDialogData = {match: Match; stage: Stage; store: TournamentStore};
type GameRow = {left: number | null; right: number | null};

@Component({
  selector: 'tn-match-dialog',
  imports: [FormsModule, Icon],
  template: `
    <form #f="ngForm" class="flex flex-col gap-6 p-6" (ngSubmit)="save()">
      <div>
        <h2 id="dialog-title">{{ left.name }} v {{ right.name }}</h2>
        <p class="text-soft">{{ data.stage.name }}, match {{ data.match.seq }}</p>
      </div>

      @if (playable) {
        <section class="flex flex-col gap-3">
          <h3>Result</h3>
          @if (!forfeit()) {
            @if (games().length) {
              <div class="grid grid-cols-[4rem_1fr_1fr_2.25rem] items-center gap-2">
                <span></span>
                <span class="truncate text-sm font-medium">{{ left.name }}</span>
                <span class="truncate text-sm font-medium">{{ right.name }}</span>
                <span></span>
                @for (g of games(); track $index; let i = $index) {
                  <span>Game {{ i + 1 }}</span>
                  <input
                    class="input text-center text-xl"
                    type="number"
                    inputmode="numeric"
                    min="0"
                    required
                    [name]="'l' + i"
                    [attr.aria-label]="'Game ' + (i + 1) + ', ' + left.name"
                    [ngModel]="g.left"
                    (ngModelChange)="score(i, 'left', $event)"
                  />
                  <input
                    class="input text-center text-xl"
                    type="number"
                    inputmode="numeric"
                    min="0"
                    required
                    [name]="'r' + i"
                    [attr.aria-label]="'Game ' + (i + 1) + ', ' + right.name"
                    [ngModel]="g.right"
                    (ngModelChange)="score(i, 'right', $event)"
                  />
                  <button
                    type="button"
                    class="btn-icon"
                    [attr.aria-label]="'Remove game ' + (i + 1)"
                    (click)="removeGame(i)"
                  >
                    <tn-icon name="close" />
                  </button>
                }
              </div>
            }
            @if (canAdd()) {
              <button type="button" class="btn self-start" (click)="addGame()">
                {{ games().length ? 'Add game' : 'Enter score' }}
              </button>
            }
          }
          <label class="field">
            Not played out
            <select
              class="input"
              name="forfeit"
              [ngModel]="forfeit()"
              (ngModelChange)="forfeit.set($event)"
            >
              <option [ngValue]="null">No, use the score</option>
              <option ngValue="right">{{ left.name }} wins by forfeit</option>
              <option ngValue="left">{{ right.name }} wins by forfeit</option>
            </select>
          </label>
          <p role="status" [class.text-fault]="problem()" class="font-medium">
            {{ problem() ?? summary() }}
          </p>
        </section>
      } @else {
        <p class="note">You can enter a result once both participants are known.</p>
      }

      <section class="grid gap-3 sm:grid-cols-2">
        <h3 class="sm:col-span-2">Time and place</h3>
        <label class="field">
          Starts
          <input class="input" type="datetime-local" name="startAt" [(ngModel)]="startAt" />
        </label>
        <label class="field">
          Ends
          <input
            class="input"
            type="datetime-local"
            name="endAt"
            [min]="startAt ?? ''"
            [(ngModel)]="endAt"
          />
        </label>
        <label class="field">
          Venue
          <select class="input" name="venueId" [(ngModel)]="venueId">
            <option [ngValue]="null">Not set</option>
            @for (v of venues; track v.id) {
              <option [ngValue]="v.id">{{ v.name }}</option>
            }
          </select>
        </label>
        <label class="field">
          Best of
          <input
            class="input"
            type="number"
            name="bestOf"
            required
            min="1"
            max="99"
            [step]="data.stage.type === 'round_robin' ? 1 : 2"
            [ngModel]="bestOf()"
            (ngModelChange)="bestOf.set($event)"
          />
        </label>
      </section>

      <div class="flex justify-end gap-2">
        <button type="button" class="btn" (click)="ref.close()">Cancel</button>
        <button class="btn btn-main" [disabled]="f.invalid || !!problem() || api.busy()">
          Save match
        </button>
      </div>
    </form>
  `,
})
export class MatchDialog {
  protected readonly data = inject<MatchDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<void>>(DialogRef);
  protected readonly api = inject(Api);

  protected readonly left = this.data.store.slot(this.data.match, 'left', this.data.stage.matches);
  protected readonly right = this.data.store.slot(
    this.data.match,
    'right',
    this.data.stage.matches,
  );
  protected readonly playable = this.left.known && this.right.known;
  protected readonly venues = this.data.store.tournament()!.venues;

  protected readonly games = signal<GameRow[]>(this.data.match.games);
  protected readonly forfeit = signal<Side | null>(this.data.match.forfeit);
  protected readonly bestOf = signal(this.data.match.bestOf);
  protected startAt = this.data.match.startAt;
  protected endAt = this.data.match.endAt;
  protected venueId = this.data.match.venueId;

  readonly #complete = computed(() =>
    this.games().filter((g): g is Game => g.left !== null && g.right !== null),
  );
  readonly #edited = computed(() => ({
    ...this.data.match,
    bestOf: this.bestOf() || 1,
    forfeit: this.forfeit(),
    games: this.forfeit() ? [] : this.#complete(),
  }));
  readonly #outcome = computed(() => outcome(this.#edited(), this.data.stage.type));
  protected readonly problem = computed(() => scoreError(this.#edited(), this.data.stage.type));
  protected readonly canAdd = computed(
    () => this.games().length < this.bestOf() && this.#outcome().state !== 'done',
  );
  protected readonly summary = computed(() => {
    const {state, winner, score} = this.#outcome();
    const tally = `${score.left}–${score.right}`;
    if (state === 'ready') return 'No result yet.';
    if (state === 'live') return `Still playing, ${tally} in games.`;
    if (!winner) return `Drawn, ${tally} in games.`;
    const name = winner === 'left' ? this.left.name : this.right.name;
    return this.forfeit() ? `${name} wins by forfeit.` : `${name} wins, ${tally} in games.`;
  });

  protected addGame() {
    this.games.update(all => [...all, {left: null, right: null}]);
  }

  protected removeGame(i: number) {
    this.games.update(all => all.toSpliced(i, 1));
  }

  protected score(i: number, side: Side, value: number | null) {
    this.games.update(all => all.with(i, {...all[i], [side]: value}));
  }

  protected async save() {
    const body: MatchInput = {
      bestOf: this.bestOf(),
      startAt: this.startAt || null,
      endAt: this.endAt || null,
      venueId: this.venueId,
    };
    if (this.playable) {
      body.forfeit = this.forfeit();
      body.games = this.#edited().games;
    }
    if (await this.data.store.change('PUT', `matches/${this.data.match.id}`, body)) {
      this.ref.close();
    }
  }
}
