import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  computed,
  type ElementRef,
  inject,
  input,
  type OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import type { PublicActivity, PublicBusiness } from '@agendamos/shared';
import { apiErrorMessage } from '../../core/api-error';
import { PageApi } from '../../core/business/page-api';
import { capitalize } from '../../core/agenda/dates';
import { weekdaysText } from '../../core/agenda/options';
import { GlowBackground } from '../../layout/glow-background';
import { dayOrder, timeRange } from '../activities/activity-text';

interface ActivityCard {
  id: string;
  name: string;
  description: string;
  times: string[];
  capacity: string;
}

/** "Lunes y miércoles · 10:00 – 12:00, cada 2 semanas". */
function scheduleLine(s: PublicActivity['schedules'][number]): string {
  const every =
    s.intervalWeeks === 1 ? '' : `, cada ${s.intervalWeeks} semanas`;
  return `${capitalize(weekdaysText(s.weekdays))} · ${timeRange(s.startTime, s.durationMin)}${every}`;
}

/** Primer día de la serie, de lunes a domingo, y después por hora. */
function bySchedule(
  a: PublicActivity['schedules'][number],
  b: PublicActivity['schedules'][number],
): number {
  const first = (s: typeof a) => Math.min(...s.weekdays.map(dayOrder));
  return first(a) - first(b) || a.startTime.localeCompare(b.startTime);
}

/** Página pública del negocio: /t/:slug. Sin login. */
@Component({
  selector: 'app-business-site',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    RouterLink,
    GlowBackground,
  ],
  templateUrl: './business-site.html',
  styleUrl: './business-site.scss',
})
export class BusinessSite implements OnInit {
  private readonly api = inject(PageApi);
  private readonly title = inject(Title);

  readonly slug = input.required<string>();

  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly business = signal<PublicBusiness | null>(null);
  protected readonly activities = signal<ActivityCard[]>([]);

  private readonly track = viewChild<ElementRef<HTMLElement>>('track');

  /** El equipo se muestra solo si hay más de una persona (no solo el dueño). */
  protected readonly showTeam = computed(
    () => (this.business()?.team.length ?? 0) > 1,
  );

  protected readonly contacts = computed(() => {
    const c = this.business()?.contact;
    if (!c) return [];
    return [
      c.instagram && {
        label: 'Instagram',
        icon: 'photo_camera',
        href: c.instagram,
      },
      c.whatsapp && {
        label: 'WhatsApp',
        icon: 'chat_bubble',
        href: c.whatsapp,
      },
      c.email && { label: 'Email', icon: 'mail', href: `mailto:${c.email}` },
    ].filter((x) => !!x);
  });

  protected readonly initial = (name: string) =>
    (name.trim().charAt(0) || '?').toUpperCase();

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [b, acts] = await Promise.all([
        this.api.publicBusiness(this.slug()),
        this.api.publicActivities(this.slug()),
      ]);
      this.business.set(b);
      this.title.setTitle(b.name);
      this.activities.set(
        acts.map((a) => ({
          id: a.id,
          name: a.name,
          description: a.description ?? '',
          times: [...a.schedules].sort(bySchedule).map(scheduleLine),
          capacity:
            a.defaultCapacity === 1
              ? 'Individual'
              : `Hasta ${a.defaultCapacity} personas`,
        })),
      );
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 404) {
        this.notFound.set(true);
        this.title.setTitle('Página no encontrada');
      } else {
        this.error.set(apiErrorMessage(err));
      }
    } finally {
      this.loading.set(false);
    }
  }

  /** Los anclas (#) recargarían la app: se baja con scroll. */
  protected goTo(id: string): void {
    document
      .getElementById(id)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected slide(dir: 1 | -1): void {
    const el = this.track()?.nativeElement;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  }
}
