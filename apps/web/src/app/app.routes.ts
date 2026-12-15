import type { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/auth.guards';
import { PublicLayout } from './layout/public-layout';

/**
 * Mapa de la app. Cada pantalla se carga a demanda (lazy): quien entra a la
 * landing no descarga el panel, y el panel no se descarga sin sesión
 * (authGuard es `canMatch`).
 *
 *   /            landing para negocios
 *   /ingresar    login
 *   /registro    alta de negocio
 *   /app/...     panel del negocio (con sesión)
 *   /t/:slug     página pública de cada negocio
 *
 * Más adelante: /invitacion/:token, /restablecer/:token y /r/:token
 * (gestión de reserva).
 */
export const routes: Routes = [
  {
    path: '',
    component: PublicLayout,
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Agenda y cupos para tu negocio',
        loadComponent: () =>
          import('./features/landing/landing-page').then((m) => m.LandingPage),
      },
      {
        path: 'ingresar',
        title: 'Ingresar',
        canActivate: [guestGuard],
        loadComponent: () =>
          import('./features/auth/login-page').then((m) => m.LoginPage),
      },
      {
        path: 'registro',
        title: 'Crear cuenta',
        canActivate: [guestGuard],
        loadComponent: () =>
          import('./features/auth/signup-page').then((m) => m.SignupPage),
      },
    ],
  },
  {
    path: 'app',
    canMatch: [authGuard],
    loadChildren: () =>
      import('./features/panel/panel.routes').then((m) => m.PANEL_ROUTES),
  },
  {
    path: 't/:slug',
    title: 'Reservas',
    loadComponent: () =>
      import('./features/business-site/business-site').then(
        (m) => m.BusinessSite,
      ),
  },
  {
    path: '**',
    title: 'Página no encontrada',
    loadComponent: () =>
      import('./features/not-found-page').then((m) => m.NotFoundPage),
  },
];
