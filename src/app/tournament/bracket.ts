import {Component, computed, input, inject} from '@angular/core';

import type {Match, Stage} from '../../../shared/types';
import {I18n} from '../i18n/i18n';
import {MatchCard} from './match-card';

const CARD = {width: 232, height: 82};
const COLUMN = CARD.width + 56;
const ROW = CARD.height + 22;
const TITLE = 40;

type Placed = {match: Match; x: number; y: number};

/** Draws an elimination group as a court, with the lines between matches painted on it. */
@Component({
  selector: 'tn-bracket',
  imports: [MatchCard],
  host: {
    class: 'block max-w-full overflow-x-auto bg-court',
    tabindex: '0',
    role: 'group',
    '[attr.aria-label]': "t('bracket.label')",
  },
  template: `
    <div
      class="relative m-4 border-4 border-white"
      [style.width.px]="layout().width"
      [style.height.px]="layout().height"
    >
      <svg
        class="absolute inset-0 size-full"
        fill="none"
        stroke="white"
        stroke-width="4"
        aria-hidden="true"
      >
        @for (path of layout().lines; track path) {
          <path [attr.d]="path" />
        }
      </svg>
      @for (t of layout().titles; track t.text) {
        <p
          class="font-sign absolute text-xl font-semibold text-white"
          [style.left.px]="t.x"
          [style.top.px]="t.y"
        >
          {{ t.text }}
        </p>
      }
      @for (p of layout().placed; track p.match.id) {
        <tn-match-card
          class="absolute"
          [style.left.px]="p.x"
          [style.top.px]="p.y"
          [style.width.px]="cardWidth"
          [match]="p.match"
          [stage]="stage()"
        />
      }
    </div>
  `,
})
export class Bracket {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  readonly stage = input.required<Stage>();
  readonly matches = input.required<Match[]>();
  protected readonly cardWidth = CARD.width;

  protected readonly layout = computed(() => {
    const all = this.matches();
    const main = all.filter(m => m.bracket === 'main' || m.bracket === 'upper');
    const lower = all.filter(m => m.bracket === 'lower');
    const finals = all.filter(m => m.bracket === 'final');
    const rounds = Math.max(...main.map(m => m.round));
    const size = 2 ** rounds;
    const double = finals.length > 0;
    const pad = 24;

    const mainRows = size / 2;
    const lowerRows = lower.length ? size / 4 : 0;
    const lowerTop = pad + TITLE + mainRows * ROW + 16;
    const height = lower.length
      ? lowerTop + TITLE + lowerRows * ROW + pad
      : pad + TITLE + mainRows * ROW + pad;

    const y = (m: Match, slots: number, rows: number, top: number) =>
      top + TITLE + ((m.position + 0.5) * rows * ROW) / slots - CARD.height / 2;

    // In double elimination, an upper round lines up with the lower round its losers drop into.
    const mainColumn = (round: number) => (double && round > 1 ? 2 * round - 3 : round - 1);
    const lastColumn = Math.max(
      ...main.map(m => mainColumn(m.round)),
      ...lower.map(m => m.round - 1),
    );
    const x = (column: number) => pad + column * COLUMN;

    const placed: Placed[] = [
      ...main.map(match => ({
        match,
        x: x(mainColumn(match.round)),
        y: y(match, size / 2 ** match.round, mainRows, pad),
      })),
      ...lower.map(match => ({
        match,
        x: x(match.round - 1),
        y: y(match, size / 4 / 2 ** Math.floor((match.round - 1) / 2), lowerRows, lowerTop),
      })),
      ...finals.map(match => ({
        match,
        x: x(lastColumn + match.round),
        y: pad + TITLE + (mainRows * ROW) / 2 - CARD.height / 2,
      })),
    ];

    const at = new Map(placed.map(p => [p.match.id, p]));
    const lines: string[] = [];
    for (const to of placed) {
      for (const [i, feed] of [to.match.leftFeed, to.match.rightFeed].entries()) {
        // Places in an earlier stage come from outside this bracket.
        if (!feed || !('matchId' in feed)) continue;
        const from = at.get(feed.matchId);
        // Losers dropping down are named on the card; lines for them would cross everything.
        if (!from || (feed.take === 'loser' && !to.match.ifNeeded)) continue;
        if (to.match.ifNeeded && i === 1) continue;
        const startX = from.x + CARD.width;
        const startY = from.y + 28;
        const endY = to.y + 28;
        const middle = to.x - 28;
        lines.push(`M${startX} ${startY}H${middle}V${endY}H${to.x}`);
      }
    }

    const titles = [
      {text: double ? this.t('bracket.upper') : '', x: pad, y: pad - 8},
      {text: lower.length ? this.t('bracket.lower') : '', x: pad, y: lowerTop - 8},
      {
        // A single match is only a final if it isn't one of many.
        text: double
          ? this.t('bracket.grandFinal')
          : rounds > 1 || this.stage().groups.length === 1
            ? this.t('bracket.final')
            : '',
        x: double ? x(lastColumn + 1) : x(rounds - 1),
        y: pad - 8,
      },
    ].filter((t, i, list) => t.text && !(i === 2 && list[0].text && t.x === list[0].x));

    const columns = lastColumn + 1 + (double ? 2 : 0);
    return {placed, lines, titles, height, width: 2 * pad + columns * COLUMN - 56 + 8};
  });
}
