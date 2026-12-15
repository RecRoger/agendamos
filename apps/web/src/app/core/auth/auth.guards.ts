import { inject } from '@angular/core';
import { type CanActivateFn, type CanMatchFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/**
 * Panel: solo con sesión. Es `canMatch`, así que sin sesión ni siquiera se
 * descarga el código del panel. Recuerda adónde quería ir (`?volver=`).
 */
export const authGuard: CanMatchFn = (_route, segments) => {
  if (inject(AuthService).isLoggedIn()) return true;
  const volver = '/' + segments.map((s) => s.path).join('/');
  return inject(Router).createUrlTree(['/ingresar'], {
    queryParams: { volver },
  });
};

/** Pantallas solo para dueños/as; el resto vuelve a la agenda. */
export const ownerGuard: CanMatchFn = () => {
  if (inject(AuthService).user()?.role === 'owner') return true;
  return inject(Router).createUrlTree(['/app/agenda']);
};

/** Ingresar / registro: si ya hay sesión, directo al panel. */
export const guestGuard: CanActivateFn = () => {
  if (!inject(AuthService).isLoggedIn()) return true;
  return inject(Router).createUrlTree(['/app']);
};

/** Solo acepta destinos internos del panel (evita redirecciones a otros sitios). */
export function safeReturnUrl(value: string | null | undefined): string {
  return value && /^\/app(\/|$|\?)/.test(value) ? value : '/app';
}
