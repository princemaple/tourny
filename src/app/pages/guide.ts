import {Component, computed, inject, signal} from '@angular/core';
import {RouterLink} from '@angular/router';

import {Example} from '../guide/example';
import {
  eliminationExample,
  fullExample,
  roundRobinExample,
  SampleNames,
  upperLowerExample,
} from '../guide/examples';
import {TryScoring} from '../guide/try-scoring';
import type {Key} from '../i18n/en';
import {I18n} from '../i18n/i18n';
import {Rich} from '../i18n/rich';

@Component({
  selector: 'tn-guide',
  imports: [RouterLink, Example, Rich, TryScoring],
  styles: `
    section {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      scroll-margin-top: 1rem;
    }
    p,
    ol,
    ul,
    dl {
      max-width: 65ch;
    }
    ol,
    ul {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      padding-left: 1.5rem;
    }
    ol {
      list-style: decimal;
    }
    ul {
      list-style: disc;
    }
    dl {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 0.5rem 1.5rem;
    }
    dt {
      font-weight: 600;
    }
  `,
  template: `
    <div class="flex flex-col gap-14">
      <header class="flex flex-col gap-4">
        <h1>{{ t('guide.title') }}</h1>
        <p class="text-lg">{{ t('guide.intro') }}</p>
        <nav class="flex flex-wrap gap-x-5 gap-y-2" [attr.aria-label]="t('guide.contents')">
          @for (s of contents; track s[0]) {
            <a class="link" routerLink="/guide" [fragment]="s[0]">{{ t(s[1]) }}</a>
          }
        </nav>
      </header>
      <section id="start">
        <h2>{{ t('guide.start') }}</h2>
        <ol>
          <li><tn-rich key="guide.start1" /></li>
          <li><tn-rich key="guide.start2" /></li>
          <li><tn-rich key="guide.start3" /></li>
          <li><tn-rich key="guide.start4" /></li>
          <li><tn-rich key="guide.start5" /></li>
          <li><tn-rich key="guide.start6" /></li>
          <li><tn-rich key="guide.start7" /></li>
          <li><tn-rich key="guide.start8" /></li>
        </ol>
      </section>
      <section id="words">
        <h2>{{ t('guide.words') }}</h2>
        <dl>
          <dt>{{ t('guide.stage') }}</dt>
          <dd>{{ t('guide.stageText') }}</dd>
          <dt>{{ t('guide.group') }}</dt>
          <dd>{{ t('guide.groupText') }}</dd>
          <dt>{{ t('guide.through') }}</dt>
          <dd>{{ t('guide.throughText') }}</dd>
          <dt>{{ t('place.group', {rank: i18n.ordinal(1), group: 'A'}) }}</dt>
          <dd>{{ t('guide.placeText') }}</dd>
          <dt>{{ t('bestOf') }}</dt>
          <dd>{{ t('guide.bestOfText') }}</dd>
        </dl>
      </section>
      <section id="round-robin">
        <h2>{{ t('type.round_robin') }}</h2>
        <p><tn-rich key="guide.robin1" /></p>
        <p><tn-rich key="guide.robin2" /></p>
        <p><tn-rich key="guide.example" [params]="{text: t('guide.robinExample')}" /></p>
        <tn-example [tournament]="roundRobin()" />
      </section>
      <section id="elimination">
        <h2>{{ t('type.elimination') }}</h2>
        <p><tn-rich key="guide.single1" /></p>
        <p><tn-rich key="guide.single2" /></p>
        <p>
          <tn-rich
            key="guide.example"
            [params]="{
              text: t('guide.singleExample', {
                first: elimination().participants[0].name,
                second: elimination().participants[1].name,
              }),
            }"
          />
        </p>
        <tn-example [tournament]="elimination()" />
      </section>
      <section id="upper-lower">
        <h2>{{ t('type.upper_lower') }}</h2>
        <p><tn-rich key="guide.double1" /></p>
        <p><tn-rich key="guide.double2" /></p>
        <p><tn-rich key="guide.example" [params]="{text: t('guide.doubleExample')}" /></p>
        <tn-example [tournament]="upperLower()" />
      </section>
      <section id="full">
        <h2>{{ t('guide.full') }}</h2>
        <p><tn-rich key="guide.fullIntro" /></p>
        <h3>{{ t('guide.setUp') }}</h3>
        <ol>
          <li>
            {{ t('guide.full1') }}
            <ul class="mt-2">
              <li><tn-rich key="guide.full1a" [params]="{stage: names().openers}" /></li>
              <li><tn-rich key="guide.full1b" [params]="{stage: names().groups}" /></li>
              <li><tn-rich key="guide.full1c" [params]="{stage: names().finals}" /></li>
            </ul>
          </li>
          <li>{{ t('guide.full2') }}</li>
          <li><tn-rich key="guide.full3" [params]="{stage: names().openers}" /></li>
          <li>
            <tn-rich
              key="guide.full4"
              [params]="{
                stage: names().groups,
                button: t('stage.fillFrom', {stage: names().openers}),
              }"
            />
          </li>
          <li>
            <tn-rich
              key="guide.full5"
              [params]="{
                stage: names().finals,
                button: t('stage.fillFrom', {stage: names().groups}),
              }"
            />
          </li>
          <li>
            <tn-rich key="guide.full6" />
            <ul class="mt-2">
              <li><tn-rich key="guide.full6a" [params]="{stage: names().openers}" /></li>
              <li><tn-rich key="guide.full6b" [params]="{stage: names().groups}" /></li>
              <li><tn-rich key="guide.full6c" [params]="{stage: names().finals}" /></li>
            </ul>
          </li>
        </ol>
        <p><tn-rich key="guide.fullDone" /></p>
        <h3>{{ t('guide.watch') }}</h3>
        <p>{{ t('guide.watchText') }}</p>
        <div class="flex flex-wrap gap-2" role="group" [attr.aria-label]="t('guide.moment')">
          @for (label of moments; track label; let i = $index) {
            <button
              type="button"
              class="btn"
              [class.btn-main]="i === moment()"
              [attr.aria-pressed]="i === moment()"
              (click)="goTo(i)"
            >
              {{ t(label) }}
            </button>
          }
        </div>
        <div>
          <div
            class="border-court flex gap-1 overflow-x-auto border-b-4"
            role="group"
            [attr.aria-label]="t('stages')"
          >
            @for (s of current().stages; track s.id; let i = $index) {
              <button
                type="button"
                class="font-sign px-4 py-2 text-xl font-semibold whitespace-nowrap -outline-offset-3"
                [class]="i === stage() ? 'bg-court text-white' : 'text-court hover:bg-court-wash'"
                [attr.aria-pressed]="i === stage()"
                (click)="stage.set(i)"
              >
                {{ s.name }}
              </button>
            }
          </div>
          <tn-example class="border-t-0" [tournament]="current()" [index]="stage()" />
        </div>
      </section>

      <section id="running">
        <h2>{{ t('guide.running') }}</h2>
        <dl>
          <dt>{{ t('guide.scores') }}</dt>
          <dd><tn-rich key="guide.scoresText" /></dd>
          <dt>{{ t('guide.noShows') }}</dt>
          <dd><tn-rich key="guide.noShowsText" /></dd>
          <dt>{{ t('guide.mistakes') }}</dt>
          <dd><tn-rich key="guide.mistakesText" /></dd>
          <dt>{{ t('guide.delays') }}</dt>
          <dd><tn-rich key="guide.delaysText" /></dd>
          <dt>{{ t('guide.spectators') }}</dt>
          <dd><tn-rich key="guide.spectatorsText" /></dd>
          <dt>{{ t('guide.sheets') }}</dt>
          <dd><tn-rich key="guide.sheetsText" /></dd>
        </dl>
      </section>
      <section id="scoring">
        <h2>{{ t('guide.scoring') }}</h2>
        <p><tn-rich key="guide.scoring1" /></p>
        <p><tn-rich key="guide.scoring2" /></p>
        <p><tn-rich key="guide.scoring3" /></p>
        <p><tn-rich key="guide.scoringTimer" /></p>
        <p><tn-rich key="guide.scoringColors" /></p>
        <p><tn-rich key="guide.scoring4" /></p>
        <p><tn-rich key="guide.scoring5" /></p>
        <p><tn-rich key="guide.scoringTry" /></p>
        <tn-try-scoring [names]="names()" />
      </section>

      <section id="careful">
        <h2>{{ t('guide.careful') }}</h2>
        <p><tn-rich key="guide.careful0" /></p>
        <ul>
          <li><tn-rich key="guide.careful1" /></li>
          <li><tn-rich key="guide.careful2" /></li>
          <li><tn-rich key="guide.careful3" /></li>
        </ul>
        <p><tn-rich key="guide.safe" /></p>
      </section>
      <!-- Floats in the corner until the end of the guide is reached. -->
      <a
        class="btn btn-main sticky bottom-4 z-10 min-h-12 self-end shadow-lg"
        routerLink="/tournaments/new"
        >{{ t('newTournament') }}</a
      >
    </div>
  `,
})
export class Guide {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  protected readonly contents: [string, Key][] = [
    ['start', 'guide.start'],
    ['words', 'guide.words'],
    ['round-robin', 'type.round_robin'],
    ['elimination', 'type.elimination'],
    ['upper-lower', 'type.upper_lower'],
    ['full', 'guide.fullShort'],
    ['running', 'guide.running'],
    ['scoring', 'guide.scoring'],
    ['careful', 'guide.careful'],
  ];

  protected readonly names = computed((): SampleNames => ({
    league: this.t('sample.league'),
    cup: this.t('sample.cup'),
    second: this.t('sample.second'),
    openers: this.t('sample.openers'),
    groups: this.t('sample.groups'),
    finals: this.t('sample.finals'),
    court: n => this.t('sample.court', {n}),
  }));
  protected readonly roundRobin = computed(() => roundRobinExample(this.names()));
  protected readonly elimination = computed(() => eliminationExample(this.names()));
  protected readonly upperLower = computed(() => upperLowerExample(this.names()));

  readonly #steps = computed(() => fullExample(this.names()));
  protected readonly moments: Key[] = [
    'guide.moment0',
    'guide.moment1',
    'guide.moment2',
    'guide.moment3',
  ];
  protected readonly moment = signal(0);
  protected readonly stage = signal(0);
  protected readonly current = computed(() => this.#steps()[this.moment()]);

  /** Shows the stage that is up next at that moment. */
  protected goTo(moment: number) {
    this.moment.set(moment);
    this.stage.set(Math.min(moment, 2));
  }
}
