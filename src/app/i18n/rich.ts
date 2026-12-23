import {Component, computed, inject, input} from '@angular/core';

import type {Params} from '../../../shared/message';
import type {Key} from './en';
import {I18n} from './i18n';

/** A message with **bold** parts and [[keys]] that show the text of a button or tab. */
@Component({
  selector: 'tn-rich',
  template: `@for (part of parts(); track $index) {
    @if (part.bold) {
      <b>{{ part.text }}</b>} @else {{{ part.text }}
    }
  }`,
})
export class Rich {
  readonly key = input.required<Key>();
  readonly params = input<Params>({});
  readonly #i18n = inject(I18n);

  protected readonly parts = computed(() =>
    this.#i18n
      .t(this.key(), this.params())
      .split(/(\*\*.+?\*\*|\[\[.+?\]\])/)
      .filter(Boolean)
      .map(text => {
        if (text.startsWith('**')) return {bold: true, text: text.slice(2, -2)};
        if (text.startsWith('[['))
          return {bold: true, text: this.#i18n.t(text.slice(2, -2) as Key)};
        return {bold: false, text};
      }),
  );
}
