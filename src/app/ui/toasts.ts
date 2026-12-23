import {Component, inject, Injectable, signal} from '@angular/core';

import {I18n} from '../i18n/i18n';

type Toast = {id: number; text: string; error: boolean};

@Injectable({providedIn: 'root'})
export class Toaster {
  #id = 0;
  readonly toasts = signal<Toast[]>([]);

  show(text: string, error = false) {
    const toast = {id: ++this.#id, text, error};
    this.toasts.update(all => [...all.filter(t => t.text !== text), toast]);
    setTimeout(() => this.dismiss(toast.id), error ? 8000 : 3000);
  }

  dismiss(id: number) {
    this.toasts.update(all => all.filter(t => t.id !== id));
  }
}

@Component({
  selector: 'tn-toasts',
  host: {
    class: 'pointer-events-none fixed inset-x-4 bottom-4 z-[1100] flex flex-col items-center gap-2',
    'aria-live': 'polite',
  },
  template: `
    @for (toast of toaster.toasts(); track toast.id) {
      <button
        type="button"
        [title]="t('dismiss')"
        class="pointer-events-auto max-w-lg rounded-sm px-4 py-3 text-left font-medium text-white shadow-lg"
        [class]="toast.error ? 'bg-fault' : 'bg-ink'"
        (click)="toaster.dismiss(toast.id)"
      >
        {{ toast.text }}
      </button>
    }
  `,
})
export class Toasts {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  protected readonly toaster = inject(Toaster);
}
