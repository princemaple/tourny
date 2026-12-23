import {outcome} from '../../../shared/results';
import type {Stage} from '../../../shared/types';
import type {I18n} from '../i18n/i18n';
import type {TournamentStore} from './store';

type Translate = I18n['t'];

function rows(stage: Stage, store: TournamentStore, t: Translate): string[][] {
  const header = t('csv.columns').split('|');
  const groups = new Map(stage.groups.map(g => [g.id, g.name]));
  return [
    header,
    ...stage.matches.map(m => {
      const siblings = stage.matches.filter(s => s.groupId === m.groupId);
      const {score} = outcome(m, stage.type);
      return [
        String(m.seq),
        groups.get(m.groupId) ?? '',
        m.bracket === 'main' ? String(m.round) : t(`csv.${m.bracket}`, {n: m.round}),
        m.startAt?.slice(0, 10) ?? '',
        m.startAt?.slice(11) ?? '',
        m.endAt?.slice(11) ?? '',
        store.venues().get(m.venueId ?? '') ?? '',
        store.slot(m, 'left', siblings).name,
        store.slot(m, 'right', siblings).name,
        m.games.length ? String(score.left) : '',
        m.games.length ? String(score.right) : '',
        m.forfeit ? t('match.forfeit') : m.games.map(g => `${g.left}:${g.right}`).join(' '),
      ];
    }),
  ];
}

// A leading = + - or @ would run as a formula in a spreadsheet.
const safe = (cell: string) => (/^[=+\-@]/.test(cell) ? `'${cell}` : cell);

/** Tab-separated, so that it pastes into spreadsheet cells. */
export const toTable = (stage: Stage, store: TournamentStore, t: Translate) =>
  rows(stage, store, t)
    .map(r => r.map(cell => safe(cell).replace(/[\t\n]/g, ' ')).join('\t'))
    .join('\n');

export const toCsv = (stage: Stage, store: TournamentStore, t: Translate) =>
  rows(stage, store, t)
    .map(r => r.map(cell => `"${safe(cell).replaceAll('"', '""')}"`).join(','))
    .join('\r\n');

export function download(name: string, text: string) {
  // The mark at the start makes Excel read the file as UTF-8.
  const url = URL.createObjectURL(new Blob(['\ufeff', text], {type: 'text/csv;charset=utf-8'}));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
