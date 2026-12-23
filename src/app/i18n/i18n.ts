import {computed, effect, inject, Injectable, signal} from '@angular/core';
import {Title} from '@angular/platform-browser';
import {RouterStateSnapshot, TitleStrategy} from '@angular/router';

import {format, Params} from '../../../shared/message';
import {en, Key, Messages} from './en';

/** Each language names itself, so that people can find their own. */
export const LANGUAGES = {
  en: 'English',
  de: 'Deutsch',
  es: 'Español',
  fr: 'Français',
  it: 'Italiano',
  ru: 'Русский',
  zh: '简体中文',
  ja: '日本語',
  ko: '한국어',
} as const;
export type Lang = keyof typeof LANGUAGES;

const LOADERS: Record<Lang, () => Promise<Messages>> = {
  en: async () => en,
  de: () => import('./de').then(m => m.de),
  es: () => import('./es').then(m => m.es),
  fr: () => import('./fr').then(m => m.fr),
  it: () => import('./it').then(m => m.it),
  ru: () => import('./ru').then(m => m.ru),
  zh: () => import('./zh').then(m => m.zh),
  ja: () => import('./ja').then(m => m.ja),
  ko: () => import('./ko').then(m => m.ko),
};

const STORED = 'tourny.lang';
const isLang = (v: string | null | undefined): v is Lang => !!v && Object.hasOwn(LANGUAGES, v);

/** The first language the browser prefers that we have, or English. */
export const pickLanguage = (preferred: readonly string[]): Lang =>
  preferred.map(tag => tag.toLowerCase().split('-')[0]).find(isLang) ?? 'en';

@Injectable({providedIn: 'root'})
export class I18n {
  readonly #current = signal<{lang: Lang; messages: Messages}>({lang: 'en', messages: en});
  readonly lang = computed(() => this.#current().lang);

  // Times are wall-clock times at the venue, so they are formatted as UTC to stay untouched.
  readonly #days = computed(
    () =>
      new Intl.DateTimeFormat(this.#locale(), {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }),
  );
  readonly #lists = computed(() => new Intl.ListFormat(this.lang()));

  /** Loads the chosen language, or the one the browser asks for. Runs before the app starts. */
  async start() {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(STORED);
    } catch {
      // Storage can be blocked. The browser's language still works.
    }
    await this.#load(isLang(stored) ? stored : pickLanguage(navigator.languages));
  }

  async choose(lang: Lang) {
    if (!(await this.#load(lang))) return;
    try {
      localStorage.setItem(STORED, lang);
    } catch {
      // It still applies until the page is closed.
    }
  }

  async #load(lang: Lang): Promise<boolean> {
    try {
      this.#current.set({lang, messages: await LOADERS[lang]()});
      document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : lang;
      return true;
    } catch (e) {
      // Stay in the language we have.
      console.error(e);
      return false;
    }
  }

  /** The browser's own variant of the language, such as en-AU, for its way of writing dates. */
  #locale() {
    const lang = this.lang();
    return navigator.languages.find(tag => tag.toLowerCase().split('-')[0] === lang) ?? lang;
  }

  readonly t = (key: Key, params?: Params): string => {
    const {lang, messages} = this.#current();
    return format(messages[key], params, lang);
  };

  ordinal(n: number): string {
    const {lang, messages} = this.#current();
    return format(messages['ordinal'], {count: n}, lang, 'ordinal');
  }

  list = (items: Iterable<string>) => this.#lists().format(items);

  day = (date: string) => this.#days().format(new Date(`${date.slice(0, 10)}T00:00Z`));

  dates(startOn: string | null, endOn: string | null): string {
    if (!startOn)
      return endOn ? this.t('dates.until', {end: this.day(endOn)}) : this.t('dates.none');
    return endOn && endOn !== startOn
      ? this.t('dates.range', {start: this.day(startOn), end: this.day(endOn)})
      : this.day(startOn);
  }

  /** An error from the API or the shared rules. `fallback` is for codes this version lacks. */
  problem(code: string | undefined, params: Params = {}, fallback = ''): string {
    const key = `error.${code}`;
    if (!Object.hasOwn(en, key)) return fallback || this.t('app.badAnswer');
    return this.t(key as Key, {...params, lost: this.t('error.lost', params)});
  }
}

/** Route titles are message keys. They follow the language while the page is open. */
@Injectable({providedIn: 'root'})
export class TranslatedTitles extends TitleStrategy {
  readonly #key = signal<Key | null>(null);

  constructor() {
    super();
    const title = inject(Title);
    const i18n = inject(I18n);
    effect(() => {
      const key = this.#key();
      if (key) title.setTitle(i18n.t(key));
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot) {
    this.#key.set((this.buildTitle(snapshot) as Key | undefined) ?? null);
  }
}
