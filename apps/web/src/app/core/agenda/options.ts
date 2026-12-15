import type { IntervalWeeks } from '@agendamos/shared';
import { WEEKDAY_NAMES } from './dates';

// Opciones de los formularios de sesiones y series.

export const DURATIONS = [30, 45, 60, 90, 120, 180];

export const FREQUENCIES: { value: IntervalWeeks; label: string }[] = [
  { value: 1, label: 'Cada semana' },
  { value: 2, label: 'Cada 2 semanas' },
  { value: 4, label: 'Cada 4 semanas' },
];

/** Chips L..D → día de la API (0 = domingo). */
export const DAY_CHIPS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(
  (label, i) => ({ label, name: WEEKDAY_NAMES[i], value: (i + 1) % 7 }),
);

/** Duraciones a ofrecer, incluyendo la actual si no es una de las comunes. */
export function durationOptions(current: number): number[] {
  return [...new Set([...DURATIONS, current])].sort((a, b) => a - b);
}

/** Chip de duración: "45 min", "1 h", "1 h 30". */
export function durationPill(min: number): string {
  if (min < 60) return `${min} min`;
  const m = min % 60;
  return `${Math.floor(min / 60)} h${m ? ` ${m}` : ''}`;
}

/** "lunes y miércoles", "martes, jueves y sábado". */
export function weekdaysText(days: number[]): string {
  const names = DAY_CHIPS.filter((d) => days.includes(d.value)).map((d) =>
    d.name.toLowerCase(),
  );
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`
    : (names[0] ?? '');
}

export const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));
