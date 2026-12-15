import type { Routes } from '@angular/router';
import { ownerGuard } from '../../core/auth/auth.guards';
import { PanelLayout } from '../../layout/panel-layout';

/** Rutas del panel (/app/...). Todo esto se descarga solo con sesión. */
export const PANEL_ROUTES: Routes = [
  {
    path: '',
    component: PanelLayout,
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Inicio',
        loadComponent: () => import('./home-page').then((m) => m.HomePage),
      },
      {
        path: 'agenda',
        title: 'Agenda',
        loadComponent: () =>
          import('../agenda/agenda-page').then((m) => m.AgendaPage),
      },
      {
        path: 'agenda/nueva',
        title: 'Nueva sesión',
        canMatch: [ownerGuard],
        loadComponent: () =>
          import('../agenda/new-session-page').then((m) => m.NewSessionPage),
      },
      {
        path: 'actividades',
        title: 'Actividades',
        canMatch: [ownerGuard],
        loadComponent: () =>
          import('../activities/activities-page').then((m) => m.ActivitiesPage),
      },
      {
        path: 'actividades/nueva',
        title: 'Nueva actividad',
        canMatch: [ownerGuard],
        loadComponent: () =>
          import('../activities/activity-form-page').then(
            (m) => m.ActivityFormPage,
          ),
      },
      {
        path: 'actividades/:id',
        title: 'Editar actividad',
        canMatch: [ownerGuard],
        loadComponent: () =>
          import('../activities/activity-form-page').then(
            (m) => m.ActivityFormPage,
          ),
      },
      {
        path: 'mi-pagina',
        title: 'Mi página',
        canMatch: [ownerGuard],
        loadComponent: () => import('../my-page/my-page').then((m) => m.MyPage),
      },
      // Próximas fases: equipo, ajustes, alumnos, mensajes.
    ],
  },
];
