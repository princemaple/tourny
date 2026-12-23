import {Component, inject, signal} from '@angular/core';
import {RouterLink} from '@angular/router';

import type {TournamentSummary} from '../../../shared/types';
import {Api} from '../api';
import {I18n} from '../i18n/i18n';

@Component({
  selector: 'tn-dashboard',
  imports: [RouterLink],
  template: `
    <div class="mb-8 flex flex-wrap items-end justify-between gap-4">
      <h1>{{ t('yourTournaments') }}</h1>
      <a class="btn btn-main" routerLink="/tournaments/new">{{ t('newTournament') }}</a>
    </div>

    @if (error(); as text) {
      <p role="alert" class="text-fault">{{ text }}</p>
    } @else if (tournaments(); as list) {
      <ul class="divide-line border-line divide-y border-y">
        @for (item of list; track item.id) {
          <li
            class="hover:bg-court-wash relative grid gap-x-8 gap-y-2 px-2 py-5 sm:grid-cols-[1fr_16rem]"
          >
            <div class="min-w-0">
              <h2>
                <a class="after:absolute after:inset-0" [routerLink]="['/tournaments', item.id]">
                  {{ item.name }}
                </a>
              </h2>
              <p class="text-soft">{{ i18n.dates(item.startOn, item.endOn) }}</p>
              <p>{{ stageNames(item) }}</p>
            </div>
            <div class="self-center text-sm">
              <p>{{ t('count.participants', {count: item.participantCount}) }}</p>
              @if (item.matchCount) {
                <progress
                  class="accent-court my-1 block h-2 w-full"
                  [value]="item.playedCount"
                  [max]="item.matchCount"
                  [attr.aria-label]="t('dash.progress')"
                ></progress>
                <p>
                  {{
                    t('dash.played', {
                      played: item.playedCount,
                      total: t('count.matches', {count: item.matchCount}),
                    })
                  }}
                </p>
              } @else {
                <p class="text-soft">{{ t('dash.undrawn') }}</p>
              }
            </div>
          </li>
        } @empty {
          <li class="py-10">
            <p class="mb-3 max-w-prose">{{ t('dash.empty') }}</p>
            <a class="link" routerLink="/guide">{{ t('app.guide') }}</a>
          </li>
        }
      </ul>
    }
  `,
})
export class Dashboard {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  protected readonly tournaments = signal<TournamentSummary[] | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly stageNames = (item: TournamentSummary) =>
    item.stages.map(s => s.name).join(this.t('dash.then'));

  constructor() {
    inject(Api)
      .get<TournamentSummary[]>('/tournaments')
      .then(
        list => this.tournaments.set(list),
        e => this.error.set(e.message),
      );
  }
}
