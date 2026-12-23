import {Component} from '@angular/core';
import {RouterLink} from '@angular/router';

@Component({
  selector: 'tn-not-found',
  imports: [RouterLink],
  template: `
    <h1>Page not found</h1>
    <p class="mt-4">
      The address may be mistyped. Go to <a class="link" routerLink="/">your tournaments</a>.
    </p>
  `,
})
export class NotFound {}
