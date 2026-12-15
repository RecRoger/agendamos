import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { GlowBackground } from '../layout/glow-background';

@Component({
  selector: 'app-not-found-page',
  imports: [RouterLink, MatButtonModule, GlowBackground],
  template: `
    <app-glow-background />
    <section class="glass-card card">
      <h1>No encontramos esta página</h1>
      <p class="muted">
        Puede que el link esté mal escrito o que la página ya no exista.
      </p>
      <a mat-flat-button routerLink="/">Ir al inicio</a>
    </section>
  `,
  styles: `
    :host {
      display: grid;
      place-items: center;
      min-height: 100dvh;
      padding: 16px;
    }
    .card {
      position: relative;
      z-index: 1;
      max-width: 440px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      align-items: flex-start;
    }
  `,
})
export class NotFoundPage {}
