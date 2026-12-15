import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  ActivityDto,
  ActivityInput,
  ActivityOverview,
  ActivityPlan,
  ActivityPlanResult,
  ScheduleCreated,
  ScheduleDto,
  ScheduleInput,
  SchedulePatch,
  ScheduleUpdated,
  SessionCancelled,
  SessionDto,
  SessionInput,
  SessionPatch,
  UserDto,
} from '@agendamos/shared';
import { firstValueFrom } from 'rxjs';
import { API } from '../auth/auth.service';

/** Pedidos de la agenda: actividades, series, sesiones y equipo. */
@Injectable({ providedIn: 'root' })
export class AgendaApi {
  private readonly http = inject(HttpClient);

  /** URL del calendario para un rango (para usar con httpResource). */
  sessionsUrl(from: string, to: string): string {
    const q = new URLSearchParams({ from, to });
    return `${API}/sessions?${q.toString()}`;
  }

  async activities(): Promise<ActivityDto[]> {
    const res = await firstValueFrom(
      this.http.get<{ items: ActivityDto[] }>(`${API}/activities`, {
        params: { active: 'true' },
      }),
    );
    return res.items;
  }

  createActivity(body: ActivityInput): Promise<ActivityDto> {
    return firstValueFrom(
      this.http.post<ActivityDto>(`${API}/activities`, body),
    );
  }

  /** Actividades con sus series y personas con reservas próximas. */
  async activityOverview(): Promise<ActivityOverview[]> {
    const res = await firstValueFrom(
      this.http.get<{ items: ActivityOverview[] }>(
        `${API}/activities/overview`,
      ),
    );
    return res.items;
  }

  updateActivity(
    id: string,
    body: Partial<ActivityInput> & { active?: boolean },
  ): Promise<ActivityDto> {
    return firstValueFrom(
      this.http.patch<ActivityDto>(`${API}/activities/${id}`, body),
    );
  }

  /** Guarda los horarios de la actividad (crea, edita o termina series). */
  saveActivityPlan(
    id: string,
    body: ActivityPlan,
  ): Promise<ActivityPlanResult> {
    return firstValueFrom(
      this.http.put<ActivityPlanResult>(`${API}/activities/${id}/plan`, body),
    );
  }

  /** Equipo activo o invitado (para elegir responsable). Solo dueños. */
  async team(): Promise<UserDto[]> {
    const res = await firstValueFrom(
      this.http.get<{ items: UserDto[] }>(`${API}/users`),
    );
    return res.items.filter((u) => u.status !== 'disabled');
  }

  // ---- Series ----

  schedule(id: string): Promise<ScheduleDto> {
    return firstValueFrom(this.http.get<ScheduleDto>(`${API}/schedules/${id}`));
  }

  createSchedule(body: ScheduleInput): Promise<ScheduleCreated> {
    return firstValueFrom(
      this.http.post<ScheduleCreated>(`${API}/schedules`, body),
    );
  }

  updateSchedule(id: string, body: SchedulePatch): Promise<ScheduleUpdated> {
    return firstValueFrom(
      this.http.patch<ScheduleUpdated>(`${API}/schedules/${id}`, body),
    );
  }

  endSchedule(id: string, endsOn: string): Promise<ScheduleUpdated> {
    return firstValueFrom(
      this.http.post<ScheduleUpdated>(`${API}/schedules/${id}/end`, {
        endsOn,
      }),
    );
  }

  // ---- Sesiones ----

  createSession(body: SessionInput): Promise<SessionDto> {
    return firstValueFrom(this.http.post<SessionDto>(`${API}/sessions`, body));
  }

  updateSession(id: string, body: SessionPatch): Promise<SessionDto> {
    return firstValueFrom(
      this.http.patch<SessionDto>(`${API}/sessions/${id}`, body),
    );
  }

  cancelSession(id: string): Promise<SessionCancelled> {
    return firstValueFrom(
      this.http.post<SessionCancelled>(`${API}/sessions/${id}/cancel`, {}),
    );
  }
}
