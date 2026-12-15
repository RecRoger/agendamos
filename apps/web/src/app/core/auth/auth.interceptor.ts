import {
  HttpErrorResponse,
  type HttpInterceptorFn,
  type HttpRequest,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { API, AuthService } from './auth.service';

/** Rutas de auth que no llevan token ni disparan un refresh al recibir 401. */
const AUTH_PATHS = /\/auth\/(login|signup|refresh|logout|password|invitations)/;

/**
 * Agrega el access token a los pedidos a la API. Si uno responde 401
 * (token vencido), renueva el token una vez y reintenta; si no se puede,
 * cierra la sesión y manda a /ingresar.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(API) || AUTH_PATHS.test(req.url)) return next(req);

  const auth = inject(AuthService);
  const router = inject(Router);

  return next(withToken(req, auth.accessToken())).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse) || err.status !== 401) {
        return throwError(() => err);
      }
      return from(auth.refreshToken()).pipe(
        switchMap((token) => {
          if (!token) {
            void router.navigate(['/ingresar'], {
              queryParams: {
                volver: router.url.startsWith('/app') ? router.url : undefined,
              },
            });
            return throwError(() => err);
          }
          return next(withToken(req, token));
        }),
      );
    }),
  );
};

function withToken(
  req: HttpRequest<unknown>,
  token: string | null,
): HttpRequest<unknown> {
  return token
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;
}
