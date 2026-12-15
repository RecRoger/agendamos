import type {
  ActivityDto,
  IntervalWeeks,
  ScheduleDto,
  SessionDto,
} from '@agendamos/shared';
import type {
  Activity,
  ClassSession,
  ScheduleRule,
  User,
} from '../database/models.js';

export function toActivityDto(a: Activity): ActivityDto {
  return {
    id: a._id.toString(),
    name: a.name,
    durationMin: a.durationMin,
    defaultCapacity: a.defaultCapacity,
    active: a.active,
    ...(a.description ? { description: a.description } : {}),
    ...(a.price !== undefined ? { price: a.price } : {}),
    ...(a.color ? { color: a.color } : {}),
  };
}

export function toScheduleDto(s: ScheduleRule): ScheduleDto {
  return {
    id: s._id.toString(),
    activityId: s.activityId.toString(),
    tutorId: s.tutorId?.toString() ?? null,
    weekdays: [...s.weekdays].sort((a, b) => a - b),
    intervalWeeks: s.intervalWeeks as IntervalWeeks,
    startTime: s.startTime,
    durationMin: s.durationMin,
    capacity: s.capacity,
    startsOn: s.startsOn,
    endsOn: s.endsOn ?? null,
    published: s.published,
    note: s.note ?? null,
    active: s.active,
  };
}

/** Sesión con los nombres de su actividad y responsable ya resueltos. */
export function toSessionDto(
  s: ClassSession,
  activities: Map<string, Pick<Activity, 'name' | 'color'>>,
  tutors: Map<string, Pick<User, 'name'>>,
): SessionDto {
  const activityId = s.activityId.toString();
  const activity = activities.get(activityId);
  const tutorId = s.tutorId?.toString();
  const tutor = tutorId ? tutors.get(tutorId) : undefined;
  return {
    id: s._id.toString(),
    activity: {
      id: activityId,
      name: activity?.name ?? '',
      color: activity?.color ?? null,
    },
    tutor: tutorId && tutor ? { id: tutorId, name: tutor.name } : null,
    scheduleId: s.scheduleId?.toString() ?? null,
    startAt: s.startAt.toISOString(),
    endAt: s.endAt.toISOString(),
    capacity: s.capacity,
    bookedCount: s.bookedCount,
    status: s.status,
    published: s.published,
    note: s.note ?? null,
  };
}
