import {describe, expect, it} from 'vitest';

import {format} from '../../../shared/message.ts';
import type {Message} from '../../../shared/message.ts';
import {de} from './de.ts';
import {en} from './en.ts';
import type {Key} from './en.ts';
import {es} from './es.ts';
import {fr} from './fr.ts';
import {it as italian} from './it.ts';
import {ja} from './ja.ts';
import {ko} from './ko.ts';
import {ru} from './ru.ts';
import {zh} from './zh.ts';

const languages = {en, de, es, fr, it: italian, ru, zh, ja, ko};
const keys = Object.keys(en) as Key[];
const texts = (m: Message) => (typeof m === 'string' ? [m] : Object.values(m));
const found = (text: string, pattern: RegExp) =>
  [...new Set([...text.matchAll(pattern)].map(m => m[1]))].sort();

describe.each(Object.entries(languages))('%s', (lang, messages) => {
  it('has every message, and only those', () => {
    expect(Object.keys(messages).sort()).toEqual([...keys].sort());
    for (const key of keys) for (const t of texts(messages[key])) expect(t, key).not.toBe('');
  });

  it('keeps the placeholders and button names', () => {
    for (const key of keys) {
      const source = found(texts(en[key]).join(), /\{(\w+)\}/g);
      for (const text of texts(messages[key])) {
        const used = found(text, /\{(\w+)\}/g);
        // General errors leave out which field it was, and "every day" its number.
        if (key.startsWith('error.') || key === 'plan.every') {
          expect(source, key).toEqual(expect.arrayContaining(used));
        } else expect(used, key).toEqual(source);
        const refs = found(text, /\[\[(.+?)\]\]/g);
        expect(refs, key).toEqual(found(texts(en[key]).join(), /\[\[(.+?)\]\]/g));
        for (const ref of refs) expect(typeof en[ref as Key], key).toBe('string');
        expect((text.match(/\*\*/g) ?? []).length % 2, key).toBe(0);
      }
    }
  });

  it('has the plural forms its numbers need', () => {
    const rule = new Intl.PluralRules(lang);
    const needed = new Set(Array.from({length: 200}, (_, n) => rule.select(n)));
    for (const key of keys) {
      const m = messages[key];
      if (typeof m === 'string' || key === 'ordinal') continue;
      if (Object.keys(m).length === 2 && lang === 'ru' && key === 'stage.through') continue;
      for (const form of needed) expect(Object.keys(m), key).toContain(form);
    }
  });

  it('has twelve columns for the export', () => {
    expect(format(messages['csv.columns']).split('|')).toHaveLength(12);
  });
});
