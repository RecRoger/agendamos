import { TitleCasePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import type {
  IntervalWeeks,
  ScheduleDto,
  SchedulePatch,
  ScheduleUpdated,
  UserDto,
} from '@agendamos/shared';
import { AgendaApi } from '../../core/agenda/agenda-api';
import {
  addMinutes,
  fromLocalDate,
  longDate,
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

export interface ScheduleEditData {
  schedule: ScheduleDto;
  zone: string;
  team: UserDto[];
  tutorWord: string;
}

/** Resultado para la agenda: qué pasó, para avisarlo. */
export interface ScheduleEditResult {
  kind: 'updated' | 'ended';
  result: ScheduleUpdated;
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** Editar la regla de una serie o fijar su última fecha. */
@Component({
  selector: 'app-schedule-edit-dialog',
  imports: [
    ReactiveFormsModule,
    TitleCasePipe,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
  ],
  template: `
    <h2 mat-dialog-title>Editar serie</h2>
    <mat-dialog-content class="content">
      <p class="muted lead">
        Los cambios se aplican a las próximas sesiones de la serie, salvo las
        que editaste una por una.
      </p>

      <form [formGroup]="form" class="content" novalidate>
        <div>
          <span class="field-label" id="sch-days">Días de la semana</span>
          <div class="pills" role="group" aria-labelledby="sch-days">
            @for (d of dayChips; track d.value) {
              <button
                type="button"
                class="pill round"
                [class.on]="days().includes(d.value)"
                [attr.aria-pressed]="days().includes(d.value)"
                [attr.aria-label]="d.name"
                (click)="toggleDay(d.value)"
              >
                {{ d.label }}
              </button>
            }
          </div>
        </div>

        <div>
          <span class="field-label" id="sch-freq">Frecuencia</span>
          <div class="pills" role="group" aria-labelledby="sch-freq">
            @for (f of frequencies; track f.value) {
              <button
                type="button"
                class="pill"
                [class.on]="interval() === f.value"
                [attr.aria-pressed]="interval() === f.value"
                (click)="interval.set(f.value)"
              >
                {{ f.label }}
              </button>
            }
          </div>
        </div>

        @if (ruleChanged()) {
          <p class="warn" role="status">
            <mat-icon aria-hidden="true">info</mat-icon>
            Las fechas que dejen de corresponder se quitan: si tienen reservas,
            se cancelan con crédito de recuperación.
          </p>
        }

        <mat-form-field appearance="outline" class="full-width">
          <mat-label>Hora de inicio</mat-label>
          <input matInput type="time" step="900" formControlName="startTime" />
        </mat-form-field>

        <div>
          <span class="field-label" id="sch-dur">Duración</span>
          <div class="pills" role="group" aria-labelledby="sch-dur">
            @for (d of durations(); track d) {
              <button
                type="button"
                class="pill"
                [class.on]="duration() === d"
                [attr.aria-pressed]="duration() === d"
                (click)="duration.set(d)"
              >
                {{ pill(d) }}
              </button>
            }
          </div>
          <p class="muted ends">Termina a las {{ endTime() }}</p>
        </div>

        <div>
          <span class="field-label">Participantes</span>
          <div class="stepper">
            <button
              type="button"
              class="step-btn"
              aria-label="Menos participantes"
              [disabled]="capacity() <= 1"
              (click)="stepCapacity(-1)"
            >
              <mat-icon>remove</mat-icon>
            </button>
            <span class="step-value" aria-live="polite">{{ capacity() }}</span>
            <button
              type="button"
              class="step-btn"
              aria-label="Más participantes"
              (click)="stepCapacity(1)"
            >
              <mat-icon>add</mat-icon>
            </button>
          </div>
        </div>

        <mat-form-field appearance="outline" class="full-width">
          <mat-label>{{ data.tutorWord | titlecase }} (opcional)</mat-label>
          <mat-select formControlName="tutorId">
            <mat-option [value]="null">Sin {{ data.tutorWord }}</mat-option>
            @for (u of data.team; track u.id) {
              <mat-option [value]="u.id">{{ u.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>

        <mat-form-field appearance="outline" class="full-width">
          <mat-label>Nota para quienes reservan (opcional)</mat-label>
          <textarea
            matInput
            formControlName="note"
            rows="2"
            maxlength="500"
            placeholder="Ej.: traer delantal"
          ></textarea>
        </mat-form-field>
      </form>

      <section class="end-box" aria-labelledby="sch-end">
        <h3 id="sch-end">Terminar la serie</h3>
        <p class="muted">
          {{ endsText }}. Elegí la última fecha con sesión: las posteriores se
          quitan. Una fecha más adelante la extiende.
        </p>
        <div class="end-row">
          <mat-form-field appearance="outline">
            <mat-label>Última fecha</mat-label>
            <input
              matInput
              type="date"
              [formControl]="endsOn"
              [min]="minDate"
            />
          </mat-form-field>
          <button
            mat-button
            type="button"
            class="btn-glass danger"
            [disabled]="saving() || !endsOn.value"
            (click)="end()"
          >
            Terminar ahí
          </button>
        </div>
      </section>

      @if (error()) {
        <p class="form-error" role="alert">{{ error() }}</p>
      }
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-button type="button" class="btn-glass" mat-dialog-close>
        Volver
      </button>
      <button
        mat-flat-button
        type="button"
        [disabled]="saving()"
        (click)="save()"
      >
        @if (saving()) {
          <mat-spinner diameter="20" />
        } @else {
          Guardar cambios
        }
      </button>
    </mat-dialog-actions>
  `,
  styleUrls: ['./_agenda-form.scss', './dialogs.scss'],
})
export class ScheduleEditDialog {
  protected readonly data = inject<ScheduleEditData>(MAT_DIALOG_DATA);
  private readonly ref = inject(
    MatDialogRef<ScheduleEditDialog, ScheduleEditResult>,
  );
  private readonly api = inject(AgendaApi);

  private readonly sch = this.data.schedule;
  protected readonly dayChips = DAY_CHIPS;
  protected readonly frequencies = FREQUENCIES;
  protected readonly pill = durationPill;
  protected readonly minDate = today(this.data.zone).toISODate()!;
  protected readonly endsText = this.sch.endsOn
    ? `Termina el ${longDate(fromLocalDate(this.sch.endsOn, this.data.zone)).toLowerCase()}`
    : `Se repite los ${weekdaysText(this.sch.weekdays)}, sin fecha de fin`;

  protected readonly form = new FormGroup({
    startTime: new FormControl(this.sch.startTime, {
      nonNullable: true,
      validators: [Validators.required],
    }),
    tutorId: new FormControl<string | null>(this.sch.tutorId),
    note: new FormControl(this.sch.note ?? '', { nonNullable: true }),
  });
  protected readonly endsOn = new FormControl(this.sch.endsOn ?? '', {
    nonNullable: true,
  });

  protected readonly days = signal<number[]>([...this.sch.weekdays]);
  protected readonly interval = signal<IntervalWeeks>(this.sch.intervalWeeks);
  protected readonly duration = signal(this.sch.durationMin);
  protected readonly capacity = signal(this.sch.capacity);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly startTime = signal(this.sch.startTime);
  protected readonly endTime = computed(() =>
    addMinutes(this.startTime(), this.duration()),
  );
  protected readonly durations = computed(() =>
    durationOptions(this.duration()),
  );
  protected readonly ruleChanged = computed(
    () =>
      !sameDays(this.days(), this.sch.weekdays) ||
      this.interval() !== this.sch.intervalWeeks,
  );

  constructor() {
    this.form.controls.startTime.valueChanges.subscribe((v) =>
      this.startTime.set(v),
    );
  }

  protected toggleDay(value: number): void {
    const days = this.days();
    if (days.includes(value)) {
      if (days.length > 1) this.days.set(days.filter((d) => d !== value));
    } else {
      this.days.set([...days, value]);
    }
  }

  protected stepCapacity(delta: number): void {
    this.capacity.update((c) => clamp(c + delta, 1, 1000));
  }

  private patch(): SchedulePatch {
    const v = this.form.getRawValue();
    const body: SchedulePatch = {};
    if (!sameDays(this.days(), this.sch.weekdays)) body.weekdays = this.days();
    if (this.interval() !== this.sch.intervalWeeks) {
      body.intervalWeeks = this.interval();
    }
    if (v.startTime !== this.sch.startTime) body.startTime = v.startTime;
    if (this.duration() !== this.sch.durationMin) {
      body.durationMin = this.duration();
    }
    if (this.capacity() !== this.sch.capacity) body.capacity = this.capacity();
    if (v.tutorId !== this.sch.tutorId) body.tutorId = v.tutorId;
    if (v.note.trim() !== (this.sch.note ?? '')) body.note = v.note.trim();
    return body;
  }

  protected async save(): Promise<void> {
    this.error.set(null);
    if (this.form.invalid) return;
    const body = this.patch();
    if (!Object.keys(body).length) {
      this.ref.close();
      return;
    }
    await this.run(async () => ({
      kind: 'updated',
      result: await this.api.updateSchedule(this.sch.id, body),
    }));
  }

  protected async end(): Promise<void> {
    this.error.set(null);
    const endsOn = this.endsOn.value;
    if (!endsOn) return;
    await this.run(async () => ({
      kind: 'ended',
      result: await this.api.endSchedule(this.sch.id, endsOn),
    }));
  }

  private async run(fn: () => Promise<ScheduleEditResult>): Promise<void> {
    this.saving.set(true);
    try {
      this.ref.close(await fn());
    } catch (err) {
      applyServerErrors(this.form, err);
      this.error.set(apiErrorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }
}

function sameDays(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((d) => b.includes(d));
}

/** Texto para el aviso después de editar o terminar. */
export function scheduleResultMessage(r: ScheduleEditResult): string {
  const n = r.result.affectedSessions;
  const changed = plural(n, 'sesión cambió', 'sesiones cambiaron');
  const base =
    r.kind === 'ended'
      ? `La serie ahora termina el ${longDate(
          fromLocalDate(r.result.schedule.endsOn ?? '', 'UTC'),
        ).toLowerCase()} (${changed})`
      : `Serie guardada: ${changed}`;
  const c = r.result.cancelledBookings;
  return c
    ? `${base}. ${plural(c, 'reserva cancelada', 'reservas canceladas')} con crédito`
    : base;
}
