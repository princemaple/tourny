import {Component, inject} from '@angular/core';
import {RouterLink} from '@angular/router';

import {I18n} from '../i18n/i18n';

@Component({
  selector: 'tn-not-found',
  imports: [RouterLink],
  template: `
    <h1>{{ t('missing.title') }}</h1>
    <p class="mt-4">
      {{ t('missing.text') }} <a class="link" routerLink="/">{{ t('yourTournaments') }}</a>
    </p>
  `,
})
export class NotFound {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
}
