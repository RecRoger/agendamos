import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import type { ActivityOverview } from '@agendamos/shared';
import { AgendaApi } from '../../core/agenda/agenda-api';
import { durationPill } from '../../core/agenda/options';
import { apiErrorMessage } from '../../core/api-error';
import { AuthService } from '../../core/auth/auth.service';
import {
  dayName,
  plural,
  repeatText,
  slotsOf,
  timeRange,
} from './activity-text';

interface ActivityCard {
  id: string;
  name: string;
  sub: string;
  description: string | null;
  badge: string;
  hasPeople: boolean;
  slots: { key: string; day: string; time: string }[];
  repeat: string;
  capacity: string;
  people: { id: string; name: string; initial: string }[];
  peopleTitle: string;
}

/** Listado de actividades: cada una se despliega con horarios y personas. */
@Component({
  selector: 'app-activities-page',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    RouterLink,
  ],
  templateUrl: './activities-page.html',
  styleUrl: './activities-page.scss',
})
export class ActivitiesPage {
  private readonly api = inject(AgendaApi);
  private readonly auth = inject(AuthService);

  private readonly zone = computed(
    () => this.auth.business()?.timezone ?? 'America/Argentina/Buenos_Aires',
  );
  private readonly tutorWord = computed(
    () => this.auth.business()?.vocabulary.tutor ?? 'responsable',
  );

  protected readonly loading = signal(true);
  protected readonly error = signal('');
  private readonly items = signal<ActivityOverview[]>([]);
  protected readonly open = signal<ReadonlySet<string>>(new Set());

  protected readonly cards = computed(() =>
    this.items().map((x) => this.toCard(x)),
  );

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const items = await this.api.activityOverview();
      this.items.set(items);
      // La primera abierta, como en el diseño.
      if (items[0] && this.open().size === 0) {
        this.open.set(new Set([items[0].activity.id]));
      }
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  protected toggle(id: string): void {
    this.open.update((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  private toCard(x: ActivityOverview): ActivityCard {
    const a = x.activity;
    const slots = slotsOf(x.schedules);
    const tutors = [
      ...new Set(
        x.schedules.flatMap((s) => (s.tutorName ? [s.tutorName] : [])),
      ),
    ];
    const word = this.tutorWord();
    const Word = word.charAt(0).toUpperCase() + word.slice(1);
    const who = tutors.length ? `${Word}: ${tutors.join(', ')}` : `Sin ${word}`;
    const first = x.schedules[0];
    const n = x.people.length;
    return {
      id: a.id,
      name: a.name,
      description: a.description ?? null,
      sub: `${who} · ${
        slots.length
          ? plural(slots.length, 'horario', 'horarios')
          : 'sin horarios'
      }`,
      badge: n
        ? plural(n, 'persona inscrita', 'personas inscritas')
        : 'Sin inscritas',
      hasPeople: n > 0,
      slots: slots.map((s, i) => ({
        key: `${i}`,
        day: dayName(s.weekday),
        time: timeRange(s.startTime, s.durationMin),
      })),
      repeat: first
        ? repeatText(first.intervalWeeks, first.endsOn, this.zone())
        : 'Sin horarios fijos: solo sesiones sueltas desde la agenda.',
      capacity: `${plural(a.defaultCapacity, 'lugar', 'lugares')} por sesión · ${durationPill(a.durationMin)}`,
      people: x.people.map((p) => ({
        ...p,
        initial: p.name.charAt(0).toUpperCase(),
      })),
      peopleTitle: String(n),
    };
  }
}
