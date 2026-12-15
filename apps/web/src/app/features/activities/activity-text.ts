import type {
  ActivitySlot,
  IntervalWeeks,
  ScheduleDto,
} from '@agendamos/shared';
import { addMinutes, fromLocalDate, longDate } from '../../core/agenda/dates';
import { DAY_CHIPS } from '../../core/agenda/options';

/** Orden de la semana empezando el lunes (0 = domingo en la API). */
export const dayOrder = (weekday: number) => (weekday + 6) % 7;

export const dayName = (weekday: number) =>
  DAY_CHIPS.find((d) => d.value === weekday)?.name ?? '';

/** Horarios de una o más series, de lunes a domingo y por hora. */
export function slotsOf(
  schedules: ScheduleDto[],
): (ActivitySlot & { durationMin: number })[] {
  return schedules
    .flatMap((s) =>
      s.weekdays.map((weekday) => ({
        weekday,
        startTime: s.startTime,
        durationMin: s.durationMin,
      })),
    )
    .sort(
      (a, b) =>
        dayOrder(a.weekday) - dayOrder(b.weekday) ||
        a.startTime.localeCompare(b.startTime),
    );
}

/** "10:00 – 12:00". */
export function timeRange(startTime: string, durationMin: number): string {
  return `${startTime} – ${addMinutes(startTime, durationMin)}`;
}

/** "Cada semana, sin fecha de fin" / "Cada 2 semanas, hasta el 11 de febrero de 2027". */
export function repeatText(
  interval: IntervalWeeks,
  endsOn: string | null,
  zone: string,
): string {
  const every = interval === 1 ? 'Cada semana' : `Cada ${interval} semanas`;
  if (!endsOn) return `${every}, sin fecha de fin`;
  const date = longDate(fromLocalDate(endsOn, zone)).toLowerCase();
  return `${every}, hasta el ${date}`;
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
