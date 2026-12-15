import { DateTime } from 'luxon';

// Fechas de la agenda: todo se muestra en la zona horaria del negocio.

const LOCALE = 'es';

export const WEEKDAY_NAMES = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];

/** Hoy (inicio del día) en la zona del negocio. */
export function today(zone: string): DateTime {
  return DateTime.now().setZone(zone).setLocale(LOCALE).startOf('day');
}

/** Fecha local "YYYY-MM-DD" → DateTime en la zona del negocio. */
export function fromLocalDate(date: string, zone: string): DateTime {
  return DateTime.fromISO(date, { zone }).setLocale(LOCALE);
}

/** Primera letra en mayúscula ("diciembre 2026" → "Diciembre 2026"). */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Diciembre 2026". */
export function monthTitle(month: DateTime): string {
  return capitalize(month.setLocale(LOCALE).toFormat('LLLL yyyy'));
}

/** "Lunes 14 de diciembre". */
export function dayTitle(day: DateTime): string {
  return `${WEEKDAY_NAMES[day.weekday - 1]} ${day.toFormat("d 'de' LLLL")}`;
}

/** "Lunes 14 de diciembre de 2026". */
export function longDate(day: DateTime): string {
  return `${dayTitle(day)} de ${day.year}`;
}

/**
 * Días de la grilla de un mes, de lunes a domingo; `null` para los huecos
 * antes del día 1 y después del último.
 */
export function monthCells(month: DateTime): (DateTime | null)[] {
  const first = month.startOf('month');
  const cells: (DateTime | null)[] = Array(first.weekday - 1).fill(null);
  for (let d = first; d.month === first.month; d = d.plus({ days: 1 })) {
    cells.push(d);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/** "HH:mm" + minutos → "HH:mm" (da la vuelta a la medianoche). */
export function addMinutes(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number);
  const total = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** "2 h", "45 min", "1 h 30 min". */
export function durationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Hora local "HH:mm" de un instante ISO. */
export function localTime(iso: string, zone: string): string {
  return DateTime.fromISO(iso, { zone }).toFormat('HH:mm');
}

/** Fecha local "YYYY-MM-DD" de un instante ISO. */
export function localDate(iso: string, zone: string): string {
  return DateTime.fromISO(iso, { zone }).toISODate()!;
}
