import { Component } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-brand-logo',
  imports: [MatIconModule],
  template: `<span class="mark"
      ><mat-icon aria-hidden="true">calendar_today</mat-icon></span
    ><span class="name">Agendamos</span>`,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 10px;
    }
    .mark {
      width: 36px;
      height: 36px;
      border-radius: 12px;
      background: var(--ag-primary);
      color: #fff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-shadow:
        0 6px 16px rgba(53, 102, 224, 0.3),
        inset 0 1px 0 rgba(255, 255, 255, 0.4);
    }
    .mark mat-icon {
      font-size: 20px;
      width: 20px;
      height: 20px;
    }
    .name {
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--ag-text);
    }
  `,
})
export class BrandLogo {}
