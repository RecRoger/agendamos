import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { safeReturnUrl } from './auth.guards';
import { authInterceptor } from './auth.interceptor';
import { API, AuthService } from './auth.service';

/** Deja correr los pedidos y promesas pendientes. */
const tick = () => new Promise((r) => setTimeout(r));

describe('safeReturnUrl', () => {
  it('acepta solo rutas del panel', () => {
    expect(safeReturnUrl('/app')).toBe('/app');
    expect(safeReturnUrl('/app/equipo?x=1')).toBe('/app/equipo?x=1');
    expect(safeReturnUrl('https://otro.sitio')).toBe('/app');
    expect(safeReturnUrl('//otro.sitio/app')).toBe('/app');
    expect(safeReturnUrl('/apple')).toBe('/app');
    expect(safeReturnUrl(undefined)).toBe('/app');
  });
});

describe('AuthService + authInterceptor', () => {
  let auth: AuthService;
  let http: HttpClient;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'ingresar', children: [] }]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('varios refresh simultáneos comparten una sola llamada', async () => {
    const a = auth.refreshToken();
    const b = auth.refreshToken();
    backend.expectOne(`${API}/auth/refresh`).flush({ accessToken: 'nuevo' });
    expect(await a).toBe('nuevo');
    expect(await b).toBe('nuevo');
    expect(auth.accessToken()).toBe('nuevo');
  });

  it('ante un 401 renueva el token y reintenta el pedido', async () => {
    const result = firstValueFrom(http.get<{ ok: boolean }>(`${API}/business`));
    await tick();

    const first = backend.expectOne(`${API}/business`);
    expect(first.request.headers.has('Authorization')).toBe(false);
    first.flush(
      { error: { code: 'UNAUTHENTICATED' } },
      { status: 401, statusText: 'Unauthorized' },
    );

    await tick();
    backend.expectOne(`${API}/auth/refresh`).flush({ accessToken: 'tok2' });
    await tick();

    const retry = backend.expectOne(`${API}/business`);
    expect(retry.request.headers.get('Authorization')).toBe('Bearer tok2');
    retry.flush({ ok: true });

    expect(await result).toEqual({ ok: true });
  });

  it('si el refresh falla, limpia la sesión y propaga el 401', async () => {
    const result = firstValueFrom(http.get(`${API}/me`));
    await tick();
    backend
      .expectOne(`${API}/me`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    await tick();
    backend
      .expectOne(`${API}/auth/refresh`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });

    await expect(result).rejects.toMatchObject({ status: 401 });
    expect(auth.isLoggedIn()).toBe(false);
  });
});
