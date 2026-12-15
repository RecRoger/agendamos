import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';

export interface ConfirmData {
  title: string;
  text: string;
  confirm: string;
  /** Acción que no se puede deshacer: botón en rojo. */
  danger?: boolean;
}

/** Confirmación simple. Cierra con `true` si se confirma. */
@Component({
  selector: 'app-confirm-dialog',
  imports: [MatButtonModule, MatDialogModule],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>
      <p class="text">{{ data.text }}</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button class="btn-glass" [mat-dialog-close]="false">
        Volver
      </button>
      <button
        mat-flat-button
        [class.danger-btn]="data.danger"
        [mat-dialog-close]="true"
        cdkFocusInitial
      >
        {{ data.confirm }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .text {
      margin: 0;
      font-size: 16px;
      line-height: 1.5;
      color: var(--ag-text);
    }
    .danger-btn:not(:disabled) {
      --mat-button-filled-container-color: var(--ag-danger);
      box-shadow: 0 8px 20px rgba(166, 51, 34, 0.25);
    }
  `,
})
export class ConfirmDialog {
  protected readonly data = inject<ConfirmData>(MAT_DIALOG_DATA);
}
