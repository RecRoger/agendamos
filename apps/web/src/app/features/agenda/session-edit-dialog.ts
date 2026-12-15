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
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import type { SessionDto, SessionPatch, UserDto } from '@agendamos/shared';
import { DateTime } from 'luxon';
import { AgendaApi } from '../../core/agenda/agenda-api';
import {
  addMinutes,
  localDate,
  localTime,
  today,
} from '../../core/agenda/dates';
import {
  clamp,
  durationOptions,
  durationPill,
} from '../../core/agenda/options';
import { apiErrorMessage, applyServerErrors } from '../../core/api-error';

export interface SessionEditData {
  session: SessionDto;
  zone: string;
  team: UserDto[];
  tutorWord: string;
}

/** Editar una sesión puntual. Devuelve la sesión actualizada al cerrar. */
@Component({
  selector: 'app-session-edit-dialog',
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
    MatSlideToggleModule,
  ],
  template: `
    <h2 mat-dialog-title>Editar sesión</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content class="content">
        <p class="muted lead">
          {{ data.session.activity.name }}
          @if (data.session.scheduleId) {
            · Es parte de una serie: después de editarla, los cambios de la
            serie ya no la modifican.
          }
        </p>

        @if (started) {
          <p class="muted note">
            La sesión ya empezó: no se puede cambiar el horario.
          </p>
        }
        <div class="row">
          <mat-form-field appearance="outline">
            <mat-label>Fecha</mat-label>
            <input
              matInput
              type="date"
              formControlName="date"
              [min]="minDate"
            />
            @if (form.controls.date.hasError('server')) {
              <mat-error>{{ form.controls.date.getError('server') }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Hora de inicio</mat-label>
            <input
              matInput
              type="time"
              step="900"
              formControlName="startTime"
            />
          </mat-form-field>
        </div>

        <div>
          <span class="field-label" id="edit-dur">Duración</span>
          <div class="pills" role="group" aria-labelledby="edit-dur">
            @for (d of durations(); track d) {
              <button
                type="button"
                class="pill"
                [class.on]="duration() === d"
                [attr.aria-pressed]="duration() === d"
                [disabled]="started"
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
              [disabled]="capacity() <= minCapacity"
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
            @if (data.session.bookedCount) {
              <span class="muted"
                >{{ data.session.bookedCount }} ya reservaron</span
              >
            }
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

        <div class="switch-row">
          <span class="switch-label">Abierta a reservas</span>
          <mat-slide-toggle
            [checked]="published()"
            (change)="published.set($event.checked)"
            aria-label="Abierta a reservas"
          />
        </div>

        @if (error()) {
          <p class="form-error" role="alert">{{ error() }}</p>
        }
      </mat-dialog-content>

      <mat-dialog-actions align="end">
        <button mat-button type="button" class="btn-glass" mat-dialog-close>
          Volver
        </button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          @if (saving()) {
            <mat-spinner diameter="20" />
          } @else {
            Guardar cambios
          }
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrls: ['./_agenda-form.scss', './dialogs.scss'],
})
export class SessionEditDialog {
  protected readonly data = inject<SessionEditData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<SessionEditDialog, SessionDto>);
  private readonly api = inject(AgendaApi);

  private readonly s = this.data.session;
  private readonly initialMinutes =
    (Date.parse(this.s.endAt) - Date.parse(this.s.startAt)) / 60_000;
  protected readonly started = Date.parse(this.s.startAt) <= Date.now();
  protected readonly minDate = today(this.data.zone).toISODate()!;
  protected readonly minCapacity = Math.max(1, this.s.bookedCount);
  protected readonly pill = durationPill;

  protected readonly form = new FormGroup({
    date: new FormControl(
      {
        value: localDate(this.s.startAt, this.data.zone),
        disabled: this.started,
      },
      { nonNullable: true, validators: [Validators.required] },
    ),
    startTime: new FormControl(
      {
        value: localTime(this.s.startAt, this.data.zone),
        disabled: this.started,
      },
      { nonNullable: true, validators: [Validators.required] },
    ),
    tutorId: new FormControl<string | null>(this.s.tutor?.id ?? null),
    note: new FormControl(this.s.note ?? '', { nonNullable: true }),
  });

  protected readonly duration = signal(this.initialMinutes);
  protected readonly capacity = signal(this.s.capacity);
  protected readonly published = signal(this.s.published);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly durations = computed(() =>
    durationOptions(this.duration()),
  );
  private readonly startTime = signal(this.form.controls.startTime.value);
  protected readonly endTime = computed(() =>
    addMinutes(this.startTime(), this.duration()),
  );

  constructor() {
    this.form.controls.startTime.valueChanges.subscribe((v) =>
      this.startTime.set(v),
    );
  }

  protected stepCapacity(delta: number): void {
    this.capacity.update((c) => clamp(c + delta, this.minCapacity, 1000));
  }

  /** Manda solo lo que cambió. */
  private patch(): SessionPatch {
    const v = this.form.getRawValue();
    const body: SessionPatch = {};
    if (!this.started) {
      const startAt = DateTime.fromISO(`${v.date}T${v.startTime}`, {
        zone: this.data.zone,
      });
      if (startAt.toMillis() !== Date.parse(this.s.startAt)) {
        body.startAt = startAt.toUTC().toISO()!;
      }
      if (this.duration() !== this.initialMinutes) {
        body.durationMin = this.duration();
      }
    }
    if (this.capacity() !== this.s.capacity) body.capacity = this.capacity();
    if (v.tutorId !== (this.s.tutor?.id ?? null)) body.tutorId = v.tutorId;
    if (v.note.trim() !== (this.s.note ?? '')) body.note = v.note.trim();
    if (this.published() !== this.s.published) {
      body.published = this.published();
    }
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
    if (body.startAt && Date.parse(body.startAt) <= Date.now()) {
      this.error.set('Esa fecha y hora ya pasaron.');
      return;
    }
    this.saving.set(true);
    try {
      this.ref.close(await this.api.updateSession(this.s.id, body));
    } catch (err) {
      applyServerErrors(this.form, err);
      this.error.set(apiErrorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }
}
