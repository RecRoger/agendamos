import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterOutlet,
} from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../core/auth/auth.service';
import { BrandLogo } from './brand-logo';
import { GlowBackground } from './glow-background';

const path = (url: string) => url.split(/[?#]/)[0];

/** Marco de las páginas públicas: landing, ingresar y registro. */
@Component({
  selector: 'app-public-layout',
  imports: [
    RouterOutlet,
    RouterLink,
    MatButtonModule,
    BrandLogo,
    GlowBackground,
  ],
  template: `
    <app-glow-background />
    <div class="content">
      <header class="bar">
        <a routerLink="/" aria-label="Agendamos, inicio" class="brand"
          ><app-brand-logo
        /></a>

        @if (isLanding()) {
          <nav aria-label="Principal" class="links">
            <a routerLink="/" fragment="como">Cómo funciona</a>
            <a routerLink="/" fragment="para-quien">Para quién</a>
          </nav>

          <div class="actions">
            @if (auth.isLoggedIn()) {
              <a mat-flat-button routerLink="/app">Mi panel</a>
            } @else {
              <a mat-button class="btn-glass" routerLink="/ingresar"
                >Ingresar</a
              >
              <a mat-flat-button routerLink="/registro" class="hide-xs"
                >Crear mi negocio</a
              >
            }
          </div>
        }
      </header>
      <main>
        <router-outlet />
      </main>
    </div>
  `,
  styles: `
    :host {
      display: block;
      position: relative;
      min-height: 100dvh;
    }
    .content {
      position: relative;
      z-index: 1;
    }
    .bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      max-width: 1200px;
      margin: 0 auto;
      padding: 16px 20px 0;
      @media (min-width: 768px) {
        padding: 24px 56px 0;
      }
    }
    .brand {
      display: inline-flex;
    }
    .links {
      display: none;
      gap: 32px;
      @media (min-width: 900px) {
        display: flex;
      }
      a {
        color: var(--ag-text);
        font-weight: 500;
      }
    }
    .actions {
      display: flex;
      gap: 12px;
      align-items: center;
    }
    .actions a {
      height: 44px;
      padding: 0 20px;
      font-size: 15px;
    }
    @media (max-width: 480px) {
      .hide-xs {
        display: none;
      }
    }
  `,
})
export class PublicLayout {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** La barra completa (links y botones) solo en la landing. */
  protected readonly isLanding = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => path(this.router.url) === '/'),
    ),
    { initialValue: path(this.router.url) === '/' },
  );
}
