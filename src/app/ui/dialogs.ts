import {Dialog, DIALOG_DATA, DialogRef} from '@angular/cdk/dialog';
import type {ComponentType} from '@angular/cdk/overlay';
import {Component, inject, Injectable} from '@angular/core';
import {FormsModule, NgForm} from '@angular/forms';

import {firstValueFrom} from 'rxjs';

import {I18n} from '../i18n/i18n';

type ConfirmData = {title: string; text: string; action: string; danger?: boolean};
export type Field = {
  name: string;
  label: string;
  value?: string | number;
  type?: 'text' | 'textarea' | 'number';
  placeholder?: string;
  hint?: string;
  optional?: boolean;
  min?: number;
  max?: number;
};
type PromptData = {title: string; fields: Field[]; action: string};

@Injectable({providedIn: 'root'})
export class Dialogs {
  readonly #dialog = inject(Dialog);

  open<R, D>(component: ComponentType<unknown>, data: D, width = '28rem'): Promise<R | undefined> {
    const ref = this.#dialog.open<R, D>(component, {
      data,
      width,
      maxWidth: 'calc(100vw - 1rem)',
      maxHeight: 'calc(100dvh - 1rem)',
      backdropClass: 'dialog-backdrop',
      ariaLabelledBy: 'dialog-title',
      panelClass: ['bg-white', 'rounded-sm', 'overflow-auto'],
    });
    return firstValueFrom(ref.closed);
  }

  async confirm(data: ConfirmData): Promise<boolean> {
    return (await this.open<boolean, ConfirmData>(ConfirmDialog, data)) === true;
  }

  prompt<R extends object>(data: PromptData): Promise<R | undefined> {
    return this.open<R, PromptData>(PromptDialog, data);
  }
}

@Component({
  selector: 'tn-confirm-dialog',
  template: `
    <div class="flex flex-col gap-4 p-6">
      <h2 id="dialog-title">{{ data.title }}</h2>
      <p>{{ data.text }}</p>
      <div class="flex justify-end gap-2">
        <button type="button" class="btn" (click)="ref.close(false)">{{ t('cancel') }}</button>
        <button
          type="button"
          class="btn"
          [class]="data.danger ? 'btn-danger' : 'btn-main'"
          (click)="ref.close(true)"
        >
          {{ data.action }}
        </button>
      </div>
    </div>
  `,
})
class ConfirmDialog {
  protected readonly t = inject(I18n).t;
  protected readonly data = inject<ConfirmData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
}

@Component({
  selector: 'tn-prompt-dialog',
  imports: [FormsModule],
  template: `
    <form #f="ngForm" class="flex flex-col gap-4 p-6" (ngSubmit)="submit(f)">
      <h2 id="dialog-title">{{ data.title }}</h2>
      @for (field of data.fields; track field.name) {
        <label class="field">
          {{ field.label }}
          @switch (field.type) {
            @case ('textarea') {
              <textarea
                class="input"
                rows="8"
                [name]="field.name"
                [ngModel]="field.value ?? ''"
                [placeholder]="field.placeholder ?? ''"
                [required]="!field.optional"
              ></textarea>
            }
            @case ('number') {
              <input
                class="input"
                type="number"
                [name]="field.name"
                [ngModel]="field.value"
                [min]="field.min ?? null"
                [max]="field.max ?? null"
                [required]="!field.optional"
              />
            }
            @default {
              <input
                class="input"
                autocomplete="off"
                [name]="field.name"
                [ngModel]="field.value ?? ''"
                [placeholder]="field.placeholder ?? ''"
                [required]="!field.optional"
              />
            }
          }
          @if (field.hint) {
            <small>{{ field.hint }}</small>
          }
        </label>
      }
      <div class="flex justify-end gap-2">
        <button type="button" class="btn" (click)="ref.close()">{{ t('cancel') }}</button>
        <button class="btn btn-main" [disabled]="f.invalid">{{ data.action }}</button>
      </div>
    </form>
  `,
})
class PromptDialog {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  protected readonly data = inject<PromptData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<unknown>>(DialogRef);

  protected submit(f: NgForm) {
    if (f.valid) this.ref.close(f.value);
  }
}
