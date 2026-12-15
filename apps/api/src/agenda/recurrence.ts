import { DateTime } from 'luxon';

/** Lo que hace falta de una serie para calcular sus fechas. */
export interface RecurrenceRule {
  /** 0 = domingo. */
  weekdays: number[];
  intervalWeeks: number;
  /** "HH:mm", hora local del negocio. */
  startTime: string;
  /** "YYYY-MM-DD", fecha local. */
  startsOn: string;
  endsOn?: string | null;
}

/** Tope de búsqueda para no iterar sin fin ante una regla rara. */
const MAX_DAYS = 366 * 3;

const localDate = (iso: string, zone: string) =>
  DateTime.fromISO(iso, { zone }).startOf('day');

/** Lunes de la semana de `d` (las semanas van de lunes a domingo). */
const mondayOf = (d: DateTime) => d.minus({ days: d.weekday - 1 });

/**
 * ¿`d` (fecha local) es un día de la serie? Las semanas se cuentan desde la
 * semana de `startsOn`: valen la 0, la `intervalWeeks`, la `2 × intervalWeeks`...
 */
function matches(rule: RecurrenceRule, start: DateTime, d: DateTime): boolean {
  if (!rule.weekdays.includes(d.weekday % 7)) return false;
  const weeks = Math.round(mondayOf(d).diff(mondayOf(start), 'days').days / 7);
  return weeks % rule.intervalWeeks === 0;
}

/** Inicio (con zona) de la sesión del día local `d`. */
function startOn(rule: RecurrenceRule, d: DateTime, zone: string): DateTime {
  return DateTime.fromISO(`${d.toISODate()}T${rule.startTime}`, { zone });
}

/**
 * Inicios de las sesiones de la serie entre dos fechas locales (ambas
 * incluidas), en la zona del negocio. Respeta `startsOn` y `endsOn`.
 * Con horario de verano, una hora inexistente se corre hacia adelante.
 */
export function occurrencesBetween(
  rule: RecurrenceRule,
  zone: string,
  fromDate: string,
  toDate: string,
): DateTime[] {
  const start = localDate(rule.startsOn, zone);
  let d = DateTime.max(start, localDate(fromDate, zone));
  let last = localDate(toDate, zone);
  if (rule.endsOn) last = DateTime.min(last, localDate(rule.endsOn, zone));

  const out: DateTime[] = [];
  for (let i = 0; d <= last && i < MAX_DAYS; i++, d = d.plus({ days: 1 })) {
    if (matches(rule, start, d)) out.push(startOn(rule, d, zone));
  }
  return out;
}

/**
 * Fecha local ("YYYY-MM-DD") de la N-ésima sesión desde `startsOn`, para
 * guardar "después de N sesiones" como `endsOn`.
 */
export function nthOccurrenceDate(
  rule: Omit<RecurrenceRule, 'endsOn'>,
  zone: string,
  n: number,
): string {
  const start = localDate(rule.startsOn, zone);
  let d = start;
  let found = 0;
  for (let i = 0; i < MAX_DAYS; i++, d = d.plus({ days: 1 })) {
    if (matches(rule, start, d) && ++found === n) return d.toISODate()!;
  }
  throw new Error('La serie no llega a esa cantidad de sesiones');
}

/** ¿La regla genera una sesión en la fecha local `date`? */
export function matchesDate(
  rule: RecurrenceRule,
  zone: string,
  date: string,
): boolean {
  return occurrencesBetween(rule, zone, date, date).length > 0;
}

/** Fecha local de hoy en la zona del negocio. */
export function todayIn(zone: string, now = new Date()): string {
  return DateTime.fromJSDate(now, { zone }).toISODate()!;
}

/** `date` + `days` días, como fecha local. */
export function addDays(date: string, days: number): string {
  return DateTime.fromISO(date).plus({ days }).toISODate()!;
}
