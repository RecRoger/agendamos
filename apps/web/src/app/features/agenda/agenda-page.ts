import { httpResource } from '@angular/common/http';
import {
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import type { ScheduleDto, SessionDto, UserDto } from '@agendamos/shared';
import type { DateTime } from 'luxon';
import { firstValueFrom } from 'rxjs';
import { AgendaApi } from '../../core/agenda/agenda-api';
import {
  capitalize,
  dayTitle,
  fromLocalDate,
  localDate,
  localTime,
  monthCells,
  monthTitle,
  today,
  WEEKDAY_NAMES,
} from '../../core/agenda/dates';
import { apiErrorMessage } from '../../core/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmDialog, type ConfirmData } from './confirm-dialog';
import {
  ScheduleEditDialog,
  type ScheduleEditData,
  type ScheduleEditResult,
  scheduleResultMessage,
} from './schedule-edit-dialog';
import { SessionEditDialog, type SessionEditData } from './session-edit-dialog';

/** Opciones comunes de los diálogos de la agenda. */
const DIALOG = {
  panelClass: 'glass-dialog',
  width: '560px',
  maxWidth: 'calc(100vw - 32px)',
  autoFocus: 'dialog' as const,
};

interface DayCell {
  key: string;
  date: DateTime;
  label: string;
  count: number;
  isToday: boolean;
  isSelected: boolean;
  aria: string;
}

interface SessionCard {
  session: SessionDto;
  time: string;
  tutor: string | null;
  places: string;
  badge: { text: string; kind: 'ok' | 'full' | 'off' };
  /** El dueño puede editarla o cancelarla (no cancelada ni terminada). */
  editable: boolean;
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** Agenda del negocio: calendario mensual + sesiones del día elegido. */
@Component({
  selector: 'app-agenda-page',
  imports: [
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatDividerModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './agenda-page.html',
  styleUrl: './agenda-page.scss',
})
export class AgendaPage {
  /** `?dia=2026-12-17`: día a mostrar (por ejemplo, después de crear). */
  readonly dia = input<string>();

  private readonly auth = inject(AuthService);
  private readonly api = inject(AgendaApi);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private team: UserDto[] | null = null;

  protected readonly weekdays = WEEKDAY_NAMES.map((d) => d.slice(0, 3));
  protected readonly businessName = computed(
    () => this.auth.business()?.name ?? '',
  );
  protected readonly isOwner = computed(
    () => this.auth.user()?.role === 'owner',
  );
  private readonly zone = computed(
    () => this.auth.business()?.timezone ?? 'UTC',
  );
  private readonly today = computed(() => today(this.zone()));
  protected readonly tutorWord = computed(
    () => this.auth.business()?.vocabulary.tutor ?? 'responsable',
  );

  protected readonly selected = linkedSignal(() => {
    const dia = this.dia();
    const d = dia ? fromLocalDate(dia, this.zone()) : null;
    return d?.isValid ? d.startOf('day') : this.today();
  });
  protected readonly month = linkedSignal(() =>
    this.selected().startOf('month'),
  );
  protected readonly monthTitle = computed(() => monthTitle(this.month()));

  protected readonly sessions = httpResource<{ items: SessionDto[] }>(() => {
    const m = this.month();
    return this.api.sessionsUrl(
      m.toUTC().toISO()!,
      m.plus({ months: 1 }).toUTC().toISO()!,
    );
  });

  /** Sesiones agrupadas por fecha local. */
  private readonly byDay = computed(() => {
    const map = new Map<string, SessionDto[]>();
    const items = this.sessions.hasValue() ? this.sessions.value().items : [];
    for (const s of items) {
      const key = localDate(s.startAt, this.zone());
      map.set(key, [...(map.get(key) ?? []), s]);
    }
    return map;
  });

  protected readonly cells = computed(() => {
    const todayKey = this.today().toISODate();
    const selectedKey = this.selected().toISODate();
    return monthCells(this.month()).map((d, i): DayCell | null => {
      if (!d) return null;
      const key = d.toISODate()!;
      const count = (this.byDay().get(key) ?? []).filter(
        (s) => s.status === 'scheduled',
      ).length;
      return {
        key: `${key}-${i}`,
        date: d,
        label: String(d.day),
        count,
        isToday: key === todayKey,
        isSelected: key === selectedKey,
        aria: `${dayTitle(d)}, ${
          count ? plural(count, 'sesión', 'sesiones') : 'sin sesiones'
        }`,
      };
    });
  });

  protected readonly dayHeading = computed(() => {
    const d = this.selected();
    const isToday = d.hasSame(this.today(), 'day');
    return (isToday ? 'Hoy · ' : '') + dayTitle(d);
  });

  protected readonly dayCards = computed(() => {
    const zone = this.zone();
    const tutorWord = capitalize(
      this.auth.business()?.vocabulary.tutor ?? 'responsable',
    );
    const now = Date.now();
    const list = this.byDay().get(this.selected().toISODate()!) ?? [];
    return list.map((s): SessionCard => {
      const left = s.capacity - s.bookedCount;
      const badge: SessionCard['badge'] =
        s.status === 'cancelled'
          ? { text: 'Cancelada', kind: 'full' }
          : !s.published
            ? { text: 'Cerrada a reservas', kind: 'off' }
            : left <= 0
              ? { text: 'Completa', kind: 'full' }
              : { text: `Quedan ${left}`, kind: 'ok' };
      return {
        session: s,
        time: `${localTime(s.startAt, zone)} – ${localTime(s.endAt, zone)}`,
        tutor: s.tutor ? `${tutorWord}: ${s.tutor.name}` : null,
        places: `${s.bookedCount} de ${s.capacity} lugares`,
        badge,
        editable:
          this.isOwner() &&
          s.status === 'scheduled' &&
          Date.parse(s.endAt) > now,
      };
    });
  });

  protected readonly dayCount = computed(() => {
    const n = this.dayCards().length;
    return n ? plural(n, 'sesión', 'sesiones') : 'Sin sesiones este día';
  });

  protected pick(day: DateTime): void {
    this.selected.set(day);
  }

  protected moveMonth(delta: number): void {
    this.month.update((m) => m.plus({ months: delta }));
  }

  protected goToday(): void {
    this.selected.set(this.today());
  }

  protected async setPublished(
    card: SessionCard,
    published: boolean,
    wholeSeries: boolean,
  ): Promise<void> {
    const s = card.session;
    await this.run(async () => {
      if (wholeSeries && s.scheduleId) {
        const res = await this.api.updateSchedule(s.scheduleId, { published });
        return `${published ? 'Abriste' : 'Cerraste'} la serie (${plural(
          res.affectedSessions,
          'sesión',
          'sesiones',
        )})`;
      }
      await this.api.updateSession(s.id, { published });
      return published
        ? 'La sesión quedó abierta a reservas'
        : 'La sesión quedó cerrada a reservas';
    });
  }

  protected async editSession(card: SessionCard): Promise<void> {
    const team = await this.loadTeam();
    if (!team) return;
    const ref = this.dialog.open<
      SessionEditDialog,
      SessionEditData,
      SessionDto
    >(SessionEditDialog, {
      data: {
        session: card.session,
        zone: this.zone(),
        team,
        tutorWord: this.tutorWord(),
      },
      ...DIALOG,
    });
    const updated = await firstValueFrom(ref.afterClosed());
    if (!updated) return;
    this.sessions.reload();
    this.selected.set(
      fromLocalDate(localDate(updated.startAt, this.zone()), this.zone()),
    );
    this.toast('Sesión guardada');
  }

  protected async cancelSession(card: SessionCard): Promise<void> {
    const s = card.session;
    const booked = s.bookedCount;
    const ref = this.dialog.open<ConfirmDialog, ConfirmData, boolean>(
      ConfirmDialog,
      {
        data: {
          title: 'Cancelar sesión',
          text:
            `${s.activity.name}, ${card.time}. ` +
            (booked
              ? `Se cancelan también ${plural(booked, 'reserva', 'reservas')}, con crédito para recuperar. Por ahora el aviso a cada persona lo mandás vos.`
              : 'No tiene reservas.') +
            ' No se puede deshacer.',
          confirm: 'Cancelar sesión',
          danger: true,
        },
        ...DIALOG,
        maxWidth: 440,
      },
    );
    if (!(await firstValueFrom(ref.afterClosed()))) return;
    await this.run(async () => {
      const res = await this.api.cancelSession(s.id);
      return res.cancelledBookings
        ? `Sesión cancelada. ${plural(res.cancelledBookings, 'reserva cancelada', 'reservas canceladas')} con crédito`
        : 'Sesión cancelada';
    });
  }

  protected async editSchedule(card: SessionCard): Promise<void> {
    const id = card.session.scheduleId;
    if (!id) return;
    let schedule: ScheduleDto;
    let team: UserDto[] | null;
    try {
      [schedule, team] = await Promise.all([
        this.api.schedule(id),
        this.loadTeam(),
      ]);
    } catch (err) {
      this.toast(apiErrorMessage(err));
      return;
    }
    if (!team) return;
    if (!schedule.active) {
      this.toast('Esta serie ya terminó');
      return;
    }
    const ref = this.dialog.open<
      ScheduleEditDialog,
      ScheduleEditData,
      ScheduleEditResult
    >(ScheduleEditDialog, {
      data: { schedule, zone: this.zone(), team, tutorWord: this.tutorWord() },
      ...DIALOG,
    });
    const result = await firstValueFrom(ref.afterClosed());
    if (!result) return;
    this.sessions.reload();
    this.toast(scheduleResultMessage(result));
  }

  /** Equipo para elegir responsable (se pide una vez). */
  private async loadTeam(): Promise<UserDto[] | null> {
    if (this.team) return this.team;
    try {
      this.team = await this.api.team();
      return this.team;
    } catch (err) {
      this.toast(apiErrorMessage(err));
      return null;
    }
  }

  /** Ejecuta una acción, recarga el calendario y avisa el resultado. */
  private async run(action: () => Promise<string>): Promise<void> {
    try {
      const message = await action();
      this.sessions.reload();
      this.toast(message);
    } catch (err) {
      this.toast(apiErrorMessage(err));
    }
  }

  private toast(message: string): void {
    this.snackBar.open(message, undefined, { duration: 3500 });
  }
}
