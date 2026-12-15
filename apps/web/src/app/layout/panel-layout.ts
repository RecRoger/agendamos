import { Clipboard } from '@angular/cdk/clipboard';
import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import {
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { AuthService } from '../core/auth/auth.service';
import { BrandLogo } from './brand-logo';
import { GlowBackground } from './glow-background';

export interface NavItem {
  label: string;
  icon: string;
  /** Ruta; sin ruta la sección todavía no existe y se muestra deshabilitada. */
  path?: string;
  ownerOnly?: boolean;
  /** Aparece en la barra inferior del celular. */
  mobile?: boolean;
}

/** Secciones del panel. Se habilitan a medida que se construyen las fases. */
export const NAV_ITEMS: NavItem[] = [
  { label: 'Inicio', icon: 'home', path: '/app', mobile: true },
  {
    label: 'Agenda',
    icon: 'calendar_today',
    path: '/app/agenda',
    mobile: true,
  },
  {
    label: 'Actividades',
    icon: 'grid_view',
    path: '/app/actividades',
    ownerOnly: true,
    mobile: true,
  },
  {
    label: 'Mi página',
    icon: 'public',
    path: '/app/mi-pagina',
    ownerOnly: true,
  },
  { label: 'Alumnos', icon: 'group', mobile: true },
  { label: 'Mensajes', icon: 'chat_bubble' },
  { label: 'Equipo', icon: 'badge', ownerOnly: true },
  { label: 'Ajustes', icon: 'tune', ownerOnly: true },
];

/**
 * Marco del panel (glassglow). Escritorio: barra lateral de vidrio.
 * Celular: encabezado con avatar y barra inferior fija.
 */
@Component({
  selector: 'app-panel-layout',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    MatDividerModule,
    MatSnackBarModule,
    BrandLogo,
    GlowBackground,
  ],
  templateUrl: './panel-layout.html',
  styleUrl: './panel-layout.scss',
})
export class PanelLayout {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly clipboard = inject(Clipboard);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly navItems = computed(() =>
    NAV_ITEMS.filter((i) => !i.ownerOnly || this.auth.user()?.role === 'owner'),
  );
  protected readonly mobileItems = computed(() =>
    this.navItems().filter((i) => i.mobile),
  );

  protected readonly initials = computed(() =>
    (this.auth.user()?.name ?? '?')
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join(''),
  );

  /** Link público de reservas del negocio (la página llega en la fase 4). */
  protected readonly bookingUrl = computed(() => {
    const slug = this.auth.business()?.slug;
    return slug ? `${location.origin}/t/${slug}` : null;
  });

  protected copyBookingUrl(): void {
    const url = this.bookingUrl();
    if (!url) return;
    const ok = this.clipboard.copy(url);
    this.snackBar.open(
      ok ? 'Link copiado' : 'No se pudo copiar el link',
      undefined,
      {
        duration: 2500,
      },
    );
  }

  protected async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/ingresar');
  }
}
