import {Component, inject, signal} from '@angular/core';
import {RouterLink} from '@angular/router';

import type {TournamentSummary} from '../../../shared/types';
import {Api} from '../api';
import {formatDates, plural} from '../format';

@Component({
  selector: 'tn-dashboard',
  imports: [RouterLink],
  template: `
    <div class="mb-8 flex flex-wrap items-end justify-between gap-4">
      <h1>Your tournaments</h1>
      <a class="btn btn-main" routerLink="/tournaments/new">New tournament</a>
    </div>

    @if (error(); as text) {
      <p role="alert" class="text-fault">{{ text }}</p>
    } @else if (tournaments(); as list) {
      <ul class="divide-line border-line divide-y border-y">
        @for (t of list; track t.id) {
          <li
            class="hover:bg-court-wash relative grid gap-x-8 gap-y-2 px-2 py-5 sm:grid-cols-[1fr_16rem]"
          >
            <div class="min-w-0">
              <h2>
                <a class="after:absolute after:inset-0" [routerLink]="['/tournaments', t.id]">
                  {{ t.name }}
                </a>
              </h2>
              <p class="text-soft">{{ dates(t.startOn, t.endOn) }}</p>
              <p>{{ stageNames(t) }}</p>
            </div>
            <div class="self-center text-sm">
              <p>{{ count(t.participantCount, 'participant') }}</p>
              @if (t.matchCount) {
                <progress
                  class="accent-court my-1 block h-2 w-full"
                  [value]="t.playedCount"
                  [max]="t.matchCount"
                  aria-label="Matches played"
                ></progress>
                <p>{{ t.playedCount }} of {{ count(t.matchCount, 'match', 'matches') }} played</p>
              } @else {
                <p class="text-soft">Matches not drawn yet</p>
              }
            </div>
          </li>
        } @empty {
          <li class="py-10">
            Nothing here yet. <a class="link" routerLink="/tournaments/new">Create a tournament</a>
            to add participants and draw the first matches, or read the
            <a class="link" routerLink="/guide">guide</a> first.
          </li>
        }
      </ul>
    }
  `,
})
export class Dashboard {
  protected readonly tournaments = signal<TournamentSummary[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly dates = formatDates;
  protected readonly count = plural;
  protected readonly stageNames = (t: TournamentSummary) =>
    t.stages.map(s => s.name).join(', then ');

  constructor() {
    inject(Api)
      .get<TournamentSummary[]>('/tournaments')
      .then(
        list => this.tournaments.set(list),
        e => this.error.set(e.message),
      );
  }
}
