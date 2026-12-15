import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import type {
  AuthResponse,
  BusinessDto,
  MeResponse,
  RefreshResponse,
  UserDto,
} from '@agendamos/shared';
import { firstValueFrom } from 'rxjs';

export const API = '/api/v1';

export interface SignupInput {
  businessName: string;
  timezone: string;
  ownerName: string;
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

/**
 * Sesión del panel. El access token vive solo en memoria (nunca en
 * localStorage); al recargar, la sesión se recupera con la cookie httpOnly
 * de refresh que maneja el navegador.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);

  private readonly token = signal<string | null>(null);
  private readonly session = signal<{
    user: UserDto;
    business: BusinessDto;
  } | null>(null);
  private refreshing: Promise<string | null> | null = null;

  readonly user = computed(() => this.session()?.user ?? null);
  readonly business = computed(() => this.session()?.business ?? null);
  readonly isLoggedIn = computed(
    () => this.token() !== null && this.session() !== null,
  );

  /** Refleja en la sesión un cambio de nombre hecho desde otra pantalla. */
  renameBusiness(name: string): void {
    this.session.update((s) =>
      s ? { ...s, business: { ...s.business, name } } : s,
    );
  }

  accessToken(): string | null {
    return this.token();
  }

  /** Al abrir la app: intenta recuperar la sesión. Nunca falla. */
  async restore(): Promise<void> {
    const token = await this.refreshToken();
    if (!token) return;
    try {
      await this.loadMe();
    } catch {
      this.clear();
    }
  }

  async login(input: LoginInput): Promise<void> {
    const res = await firstValueFrom(
      this.http.post<AuthResponse>(`${API}/auth/login`, input, {
        withCredentials: true,
      }),
    );
    this.token.set(res.accessToken);
    await this.loadMe();
  }

  async signup(input: SignupInput): Promise<void> {
    const res = await firstValueFrom(
      this.http.post<AuthResponse>(`${API}/auth/signup`, input, {
        withCredentials: true,
      }),
    );
    this.token.set(res.accessToken);
    if (res.business) {
      this.session.set({ user: res.user, business: res.business });
    } else {
      await this.loadMe();
    }
  }

  async logout(): Promise<void> {
    try {
      await firstValueFrom(
        this.http.post<void>(`${API}/auth/logout`, null, {
          withCredentials: true,
        }),
      );
    } finally {
      this.clear();
    }
  }

  /**
   * Pide un access token nuevo con la cookie. Si hay varios pedidos a la vez
   * (por ejemplo, varios 401 juntos), comparten una sola llamada.
   */
  refreshToken(): Promise<string | null> {
    this.refreshing ??= firstValueFrom(
      this.http.post<RefreshResponse>(`${API}/auth/refresh`, null, {
        withCredentials: true,
      }),
    )
      .then((res) => {
        this.token.set(res.accessToken);
        return res.accessToken;
      })
      .catch(() => {
        this.clear();
        return null;
      })
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }

  /** Olvida la sesión local (sin llamar a la API). */
  clear(): void {
    this.token.set(null);
    this.session.set(null);
  }

  private async loadMe(): Promise<void> {
    const me = await firstValueFrom(this.http.get<MeResponse>(`${API}/me`));
    this.session.set(me);
  }
}
