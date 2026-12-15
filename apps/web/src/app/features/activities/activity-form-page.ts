import { TitleCasePipe } from '@angular/common';
import {
  Component,
  computed,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import type {
  ActivityOverview,
  ActivityPlan,
  ActivityPlanResult,
  IntervalWeeks,
  UserDto,
} from '@agendamos/shared';
import { firstValueFrom } from 'rxjs';
import { AgendaApi } from '../../core/agenda/agenda-api';
import { addMinutes, today } from '../../core/agenda/dates';
import {
  clamp,
  DAY_CHIPS,
  durationOptions,
  durationPill,
  FREQUENCIES,
} from '../../core/agenda/options';
import { apiErrorMessage, applyServerErrors } from '../../core/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmDialog, type ConfirmData } from '../agenda/confirm-dialog';
import {
  dayName,
  dayOrder,
  plural,
  repeatText,
  slotsOf,
} from './activity-text';

type EndMode = 'never' | 'date';

interface SlotRow {
  key: number;
  weekday: number;
  startTime: string;
}

const END_MODES: { value: EndMode; label: string }[] = [
  { value: 'never', label: 'Nunca' },
  { value: 'date', label: 'En una fecha' },
];

const DIALOG = {
  panelClass: 'glass-dialog',
  width: '440px',
  maxWidth: 'calc(100vw - 32px)',
  autoFocus: 'dialog' as const,
};

/**
 * Crear o editar una actividad con sus horarios. Los horarios se guardan
 * como series (una por hora distinta) con `PUT /activities/:id/plan`.
 */
@Component({
  selector: 'app-activity-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TitleCasePipe,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
  ],
  templateUrl: './activity-form-page.html',
  styleUrl: './activity-form-page.scss',
})
export class ActivityFormPage implements OnInit {
  private readonly api = inject(AgendaApi);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);

  /** Id de la ruta (`/app/actividades/:id`); vacío al crear. */
  readonly id = input<string>('');
  protected readonly isEdit = computed(() => !!this.id());

  protected readonly zone = computed(
    () => this.auth.business()?.timezone ?? 'America/Argentina/Buenos_Aires',
  );
  protected readonly tutorWord = computed(
    () => this.auth.business()?.vocabulary.tutor ?? 'responsable',
  );

  protected readonly dayOptions = [...DAY_CHIPS].sort(
    (a, b) => dayOrder(a.value) - dayOrder(b.value),
  );
  protected readonly frequencies = FREQUENCIES;
  protected readonly endModes = END_MODES;

  protected readonly loading = signal(false);
  protected readonly loadError = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly team = signal<UserDto[]>([]);
  /** Lo que había al abrir (edición). */
  private readonly original = signal<ActivityOverview | null>(null);

  protected readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
    description: new FormControl('', { nonNullable: true }),
    tutorId: new FormControl<string | null>(null),
    endsOn: new FormControl('', { nonNullable: true }),
  });
  private readonly values = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  protected readonly capacity = signal(6);
  protected readonly duration = signal(60);
  protected readonly durations = computed(() =>
    durationOptions(this.duration()),
  );
  protected readonly pillLabel = durationPill;
  protected readonly interval = signal<IntervalWeeks>(1);
  protected readonly endMode = signal<EndMode>('never');
  private nextKey = 1;
  protected readonly slots = signal<SlotRow[]>([
    { key: 0, weekday: 1, startTime: '18:00' },
  ]);

  /** Horas que tenía la actividad y ya no están (se terminan sus series). */
  protected readonly removedTimes = computed(() => {
    const now = new Set(this.slots().map((s) => s.startTime));
    const before = this.original()?.schedules.map((s) => s.startTime) ?? [];
    return [...new Set(before)].filter((t) => !now.has(t));
  });

  /** Las series existentes tenían valores distintos entre sí. */
  protected readonly mixed = computed(() => {
    const list = this.original()?.schedules ?? [];
    const key = (s: (typeof list)[number]) =>
      `${s.intervalWeeks}|${s.endsOn}|${s.tutorId}`;
    return new Set(list.map(key)).size > 1;
  });

  protected readonly summary = computed(() => {
    const v = this.values();
    const tutor = this.team().find((u) => u.id === v.tutorId);
    const word = this.tutorWord();
    const sorted = [...this.slots()].sort(
      (a, b) =>
        dayOrder(a.weekday) - dayOrder(b.weekday) ||
        a.startTime.localeCompare(b.startTime),
    );
    const cap = this.capacity();
    return {
      name: v.name?.trim() || 'Actividad sin nombre',
      tutor: tutor
        ? `${word.charAt(0).toUpperCase() + word.slice(1)}: ${tutor.name}`
        : `Sin ${word}`,
      capacity: `Hasta ${plural(cap, 'participante', 'participantes')} por sesión · ${durationPill(this.duration())}`,
      slots: sorted.length
        ? sorted
            .map(
              (s) =>
                `${dayName(s.weekday)} ${s.startTime} – ${this.until(s.startTime)}`,
            )
            .join(' · ')
        : 'Sin horarios fijos',
      repeat: sorted.length
        ? `Se repite ${repeatText(
            this.interval(),
            this.endMode() === 'date' && v.endsOn ? v.endsOn : null,
            this.zone(),
          ).replace(/^Cada/, 'cada')}`
        : 'Solo sesiones sueltas desde la agenda',
      people: this.original()
        ? plural(
            this.original()!.people.length,
            'persona inscrita',
            'personas inscritas',
          )
        : null,
    };
  });

  /** Actividad ya creada en un intento anterior que falló en los horarios. */
  private createdId = '';

  ngOnInit(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const [team, items] = await Promise.all([
        this.api.team(),
        this.id() ? this.api.activityOverview() : Promise.resolve(null),
      ]);
      this.team.set(team);
      if (!items) {
        this.form.controls.tutorId.setValue(this.auth.user()?.id ?? null);
        return;
      }
      const item = items.find((x) => x.activity.id === this.id());
      if (!item) {
        this.loadError.set('No encontramos esa actividad.');
        return;
      }
      this.fill(item);
    } catch (err) {
      this.loadError.set(apiErrorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  private fill(item: ActivityOverview): void {
    const a = item.activity;
    const first = item.schedules[0];
    this.original.set(item);
    this.form.patchValue({
      name: a.name,
      description: a.description ?? '',
      tutorId: first?.tutorId ?? null,
      endsOn: first?.endsOn ?? '',
    });
    this.capacity.set(a.defaultCapacity);
    this.duration.set(a.durationMin);
    this.interval.set(first?.intervalWeeks ?? 1);
    this.endMode.set(first?.endsOn ? 'date' : 'never');
    this.slots.set(
      slotsOf(item.schedules).map(({ weekday, startTime }) => ({
        weekday,
        startTime,
        key: this.nextKey++,
      })),
    );
  }

  protected until(startTime: string): string {
    return addMinutes(startTime, this.duration());
  }

  protected stepCapacity(delta: number): void {
    this.capacity.update((c) => clamp(c + delta, 1, 1000));
  }

  protected setDay(key: number, weekday: number): void {
    this.slots.update((rows) =>
      rows.map((r) => (r.key === key ? { ...r, weekday } : r)),
    );
  }

  protected setTime(key: number, startTime: string): void {
    if (!startTime) return;
    this.slots.update((rows) =>
      rows.map((r) => (r.key === key ? { ...r, startTime } : r)),
    );
  }

  protected addSlot(): void {
    const last = this.slots().at(-1);
    this.slots.update((rows) => [
      ...rows,
      {
        key: this.nextKey++,
        weekday: 1,
        startTime: last?.startTime ?? '18:00',
      },
    ]);
  }

  protected removeSlot(key: number): void {
    this.slots.update((rows) => rows.filter((r) => r.key !== key));
  }

  protected setEndMode(mode: EndMode): void {
    this.endMode.set(mode);
    const endsOn = this.form.controls.endsOn;
    if (mode === 'date' && !endsOn.value) {
      endsOn.setValue(today(this.zone()).plus({ months: 2 }).toISODate() ?? '');
    }
  }

  protected async submit(): Promise<void> {
    this.error.set('');
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const rows = this.slots();
    const seen = new Set(rows.map((r) => `${r.weekday} ${r.startTime}`));
    if (seen.size !== rows.length) {
      this.error.set('Hay dos horarios iguales. Cambiá o quitá uno.');
      return;
    }
    const endsOn = rows.length && this.endMode() === 'date' ? v.endsOn : null;
    if (endsOn !== null && endsOn < (today(this.zone()).toISODate() ?? '')) {
      this.error.set('La fecha de fin ya pasó.');
      return;
    }

    const fields = {
      name: v.name.trim(),
      description: v.description.trim(),
      durationMin: this.duration(),
      defaultCapacity: this.capacity(),
    };
    const plan: ActivityPlan = {
      slots: rows.map(({ weekday, startTime }) => ({ weekday, startTime })),
      intervalWeeks: this.interval(),
      endsOn,
      tutorId: v.tutorId,
    };

    this.saving.set(true);
    try {
      let id = this.id() || this.createdId;
      if (id) {
        await this.api.updateActivity(id, fields);
      } else {
        const { description, ...rest } = fields;
        const created = await this.api.createActivity({
          ...rest,
          ...(description ? { description } : {}),
        });
        id = created.id;
        this.createdId = id;
      }
      // Al crear sin horarios no hace falta tocar series.
      const res =
        this.isEdit() || rows.length
          ? await this.api.saveActivityPlan(id, plan)
          : null;
      this.snackBar.open(this.savedMessage(res), undefined, {
        duration: 4000,
      });
      await this.router.navigate(['/app/actividades']);
    } catch (err) {
      if (!applyServerErrors(this.form, err)) {
        this.error.set(apiErrorMessage(err));
      }
    } finally {
      this.saving.set(false);
    }
  }

  private savedMessage(res: ActivityPlanResult | null): string {
    const base = this.isEdit() ? 'Actividad guardada' : 'Actividad creada';
    if (!res || !res.affectedSessions) return base;
    const n = plural(res.affectedSessions, 'sesión', 'sesiones');
    const cancelled = res.cancelledBookings
      ? `; ${plural(res.cancelledBookings, 'reserva cancelada', 'reservas canceladas')} con crédito`
      : '';
    return this.isEdit()
      ? `${base}: cambiaron ${n} de la agenda${cancelled}`
      : `${base}: ${n} en la agenda`;
  }

  protected async archive(): Promise<void> {
    const item = this.original();
    if (!item) return;
    const series = item.schedules.length;
    const ref = this.dialog.open<ConfirmDialog, ConfirmData, boolean>(
      ConfirmDialog,
      {
        data: {
          title: 'Archivar actividad',
          text:
            `${item.activity.name} deja de aparecer en el listado y en tu link. ` +
            (series
              ? 'Sus horarios se terminan: las próximas sesiones se borran, o se cancelan con crédito si tienen reservas.'
              : 'No tiene horarios fijos.'),
          confirm: 'Archivar',
          danger: true,
        },
        ...DIALOG,
      },
    );
    if (!(await firstValueFrom(ref.afterClosed()))) return;
    this.saving.set(true);
    try {
      await this.api.updateActivity(item.activity.id, { active: false });
      this.snackBar.open('Actividad archivada', undefined, { duration: 3500 });
      await this.router.navigate(['/app/actividades']);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }
}
