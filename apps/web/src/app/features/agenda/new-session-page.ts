import {
  Component,
  computed,
  inject,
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
import { TitleCasePipe } from '@angular/common';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import type { ActivityDto, IntervalWeeks, UserDto } from '@agendamos/shared';
import { DateTime } from 'luxon';
import { AgendaApi } from '../../core/agenda/agenda-api';
import {
  addMinutes,
  dayTitle,
  durationLabel,
  fromLocalDate,
  longDate,
  monthCells,
  monthTitle,
  today,
} from '../../core/agenda/dates';
import {
  clamp,
  DAY_CHIPS,
  durationOptions,
  durationPill,
  FREQUENCIES,
  weekdaysText,
} from '../../core/agenda/options';
import { apiErrorMessage, applyServerErrors } from '../../core/api-error';
import { AuthService } from '../../core/auth/auth.service';

type EndMode = 'never' | 'date' | 'count';

const END_MODES: { value: EndMode; label: string }[] = [
  { value: 'never', label: 'Nunca' },
  { value: 'date', label: 'En una fecha' },
  { value: 'count', label: 'Después de' },
];

/** Alta de una sesión suelta o de una serie que se repite. */
@Component({
  selector: 'app-new-session-page',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    TitleCasePipe,
    MatAutocompleteModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatSlideToggleModule,
  ],
  templateUrl: './new-session-page.html',
  styleUrl: './new-session-page.scss',
})
export class NewSessionPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly api = inject(AgendaApi);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly frequencies = FREQUENCIES;
  protected readonly endModes = END_MODES;
  protected readonly dayChips = DAY_CHIPS;
  protected readonly weekLetters = DAY_CHIPS.map((d) => d.label);

  private readonly zone = computed(
    () => this.auth.business()?.timezone ?? 'UTC',
  );
  private readonly today = computed(() => today(this.zone()));
  protected readonly tutorWord = computed(
    () => this.auth.business()?.vocabulary.tutor ?? 'responsable',
  );

  // ---- Datos ----
  protected readonly activities = signal<ActivityDto[]>([]);
  protected readonly team = signal<UserDto[]>([]);

  // ---- Campos de texto ----
  protected readonly form = new FormGroup({
    activity: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
    tutorId: new FormControl<string | null>(null),
    startTime: new FormControl('18:00', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    endsOn: new FormControl('', { nonNullable: true }),
    note: new FormControl('', { nonNullable: true }),
  });
  private readonly values = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  // ---- Resto del estado ----
  protected readonly date = signal<DateTime>(DateTime.now());
  protected readonly calMonth = signal<DateTime>(DateTime.now());
  protected readonly duration = signal(60);
  protected readonly capacity = signal(6);
  protected readonly published = signal(true);
  protected readonly repeat = signal(false);
  protected readonly interval = signal<IntervalWeeks>(1);
  protected readonly days = signal<number[]>([]);
  protected readonly endMode = signal<EndMode>('count');
  protected readonly count = signal(8);

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  // ---- Derivados ----

  /** Actividad existente con el nombre escrito (sin distinguir mayúsculas). */
  protected readonly matchedActivity = computed(() => {
    const name = (this.values().activity ?? '').trim().toLowerCase();
    return this.activities().find((a) => a.name.toLowerCase() === name) ?? null;
  });

  protected readonly activityOptions = computed(() => {
    const q = (this.values().activity ?? '').trim().toLowerCase();
    return this.activities().filter((a) => a.name.toLowerCase().includes(q));
  });

  /** Texto escrito que todavía no es una actividad: se ofrece crearla. */
  protected readonly newActivityName = computed(() => {
    const name = (this.values().activity ?? '').trim();
    return name.length >= 2 && !this.matchedActivity() ? name : null;
  });

  protected readonly durations = computed(() =>
    durationOptions(this.duration()),
  );

  protected readonly calTitle = computed(() => monthTitle(this.calMonth()));
  protected readonly canGoBack = computed(
    () => this.calMonth() > this.today().startOf('month'),
  );
  protected readonly calCells = computed(() => {
    const t = this.today();
    const sel = this.date();
    return monthCells(this.calMonth()).map((d) =>
      d
        ? {
            date: d,
            label: String(d.day),
            past: d < t,
            isToday: d.hasSame(t, 'day'),
            selected: d.hasSame(sel, 'day'),
            aria: dayTitle(d),
          }
        : null,
    );
  });

  protected readonly endTime = computed(() =>
    addMinutes(this.values().startTime || '00:00', this.duration()),
  );

  protected readonly summary = computed(() => {
    const start = this.values().startTime || '--:--';
    const cap = this.capacity();
    return {
      date: longDate(this.date()),
      time: `${start} – ${this.endTime()} (${durationLabel(this.duration())})`,
      capacity: `Hasta ${cap} ${cap === 1 ? 'participante' : 'participantes'}`,
      repeat: this.repeatText(),
      published: this.published()
        ? 'Abierta a reservas desde tu link'
        : 'Cerrada a reservas: no aparece en tu link',
    };
  });

  ngOnInit(): void {
    const t = this.today();
    this.date.set(t);
    this.calMonth.set(t.startOf('month'));
    this.days.set([t.weekday % 7]);
    this.form.controls.tutorId.setValue(this.auth.user()?.id ?? null);
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const [activities, team] = await Promise.all([
        this.api.activities(),
        this.api.team(),
      ]);
      this.activities.set(activities);
      this.team.set(team);
    } catch (err) {
      this.error.set(apiErrorMessage(err, 'No se pudieron cargar los datos.'));
    }
  }

  protected readonly pillLabel = durationPill;

  // ---- Acciones del formulario ----

  /** Al elegir una actividad existente se precargan su duración y cupo. */
  protected onActivityPicked(name: string): void {
    const a = this.activities().find((x) => x.name === name);
    if (!a) return;
    this.duration.set(a.durationMin);
    this.capacity.set(a.defaultCapacity);
  }

  protected pickDate(d: DateTime): void {
    // Con un solo día de repetición, sigue a la fecha elegida.
    if (this.days().length <= 1) this.days.set([d.weekday % 7]);
    this.date.set(d);
  }

  protected moveMonth(delta: number): void {
    this.calMonth.update((m) => m.plus({ months: delta }));
  }

  protected stepCapacity(delta: number): void {
    this.capacity.update((c) => clamp(c + delta, 1, 1000));
  }

  protected stepCount(delta: number): void {
    this.count.update((c) => clamp(c + delta, 2, 52));
  }

  protected toggleDay(value: number): void {
    const days = this.days();
    if (days.includes(value)) {
      if (days.length > 1) this.days.set(days.filter((d) => d !== value));
    } else {
      this.days.set([...days, value]);
    }
  }

  protected setEndMode(mode: EndMode): void {
    this.endMode.set(mode);
    const endsOn = this.form.controls.endsOn;
    if (mode === 'date' && !endsOn.value) {
      endsOn.setValue(this.date().plus({ weeks: 8 }).toISODate()!);
    }
  }

  private repeatText(): string {
    if (!this.repeat()) return 'No se repite, es una sesión única';
    const list = weekdaysText(this.days());
    const every =
      this.interval() === 1 ? 'cada semana' : `cada ${this.interval()} semanas`;
    const mode = this.endMode();
    const endsOn = this.values().endsOn;
    const end =
      mode === 'never'
        ? 'sin fecha de fin'
        : mode === 'count'
          ? `${this.count()} sesiones en total`
          : endsOn
            ? `hasta el ${longDate(fromLocalDate(endsOn, this.zone()))}`
            : 'elegí la fecha de fin';
    return `Se repite ${every} los ${list}, ${end}`;
  }

  // ---- Guardar ----

  protected async submit(): Promise<void> {
    this.error.set(null);
    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    const v = this.form.getRawValue();
    const startsOn = this.date().toISODate()!;
    if (this.repeat() && this.endMode() === 'date') {
      if (!v.endsOn || v.endsOn < startsOn) {
        this.form.controls.endsOn.setErrors({
          server: 'Tiene que ser posterior al inicio',
        });
        return;
      }
    }
    const start = DateTime.fromISO(`${startsOn}T${v.startTime}`, {
      zone: this.zone(),
    });
    if (!this.repeat() && start.toMillis() <= Date.now()) {
      this.error.set('Esa fecha y hora ya pasaron.');
      return;
    }

    this.saving.set(true);
    try {
      const activityId = await this.ensureActivity(v.activity.trim());
      const common = {
        activityId,
        tutorId: v.tutorId,
        durationMin: this.duration(),
        capacity: this.capacity(),
        published: this.published(),
        ...(v.note.trim() ? { note: v.note.trim() } : {}),
      };
      let message: string;
      if (this.repeat()) {
        const mode = this.endMode();
        const res = await this.api.createSchedule({
          ...common,
          weekdays: this.days(),
          intervalWeeks: this.interval(),
          startTime: v.startTime,
          startsOn,
          ...(mode === 'date' ? { endsOn: v.endsOn } : {}),
          ...(mode === 'count' ? { occurrences: this.count() } : {}),
        });
        const n = res.sessionsCreated;
        message = `Serie creada: ${n} ${n === 1 ? 'sesión' : 'sesiones'} en la agenda`;
      } else {
        await this.api.createSession({
          ...common,
          startAt: start.toUTC().toISO()!,
        });
        message = 'Sesión creada';
      }
      this.snackBar.open(message, undefined, { duration: 3000 });
      await this.router.navigate(['/app/agenda'], {
        queryParams: { dia: startsOn },
      });
    } catch (err) {
      applyServerErrors(this.form, err);
      this.error.set(apiErrorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  /** Id de la actividad elegida; si es nueva, la crea con lo del formulario. */
  private async ensureActivity(name: string): Promise<string> {
    const existing = this.matchedActivity();
    if (existing) return existing.id;
    const created = await this.api.createActivity({
      name,
      durationMin: this.duration(),
      defaultCapacity: this.capacity(),
    });
    this.activities.update((list) => [...list, created]);
    return created.id;
  }
}
