import {
  addDays,
  nthOccurrenceDate,
  occurrencesBetween,
  todayIn,
} from './recurrence.js';

const BA = 'America/Argentina/Buenos_Aires';
const iso = (dts: { toISO: () => string | null }[]) =>
  dts.map((d) => d.toISO());

describe('recurrencia de series', () => {
  it('genera varios días por semana en la hora del negocio', () => {
    const rule = {
      weekdays: [1, 3], // lunes y miércoles
      intervalWeeks: 1,
      startTime: '18:30',
      startsOn: '2026-12-14', // lunes
    };
    const out = occurrencesBetween(rule, BA, '2026-12-14', '2026-12-27');
    expect(iso(out)).toEqual([
      '2026-12-14T18:30:00.000-03:00',
      '2026-12-16T18:30:00.000-03:00',
      '2026-12-21T18:30:00.000-03:00',
      '2026-12-23T18:30:00.000-03:00',
    ]);
    expect(out[0].toUTC().toISO()).toBe('2026-12-14T21:30:00.000Z');
  });

  it('cada 2 semanas cuenta desde la semana de inicio', () => {
    const rule = {
      weekdays: [4], // jueves
      intervalWeeks: 2,
      startTime: '10:00',
      startsOn: '2026-12-16', // miércoles: el primer jueves es el 17
    };
    const out = occurrencesBetween(rule, BA, '2026-12-01', '2027-01-31');
    expect(out.map((d) => d.toISODate())).toEqual([
      '2026-12-17',
      '2026-12-31',
      '2027-01-14',
      '2027-01-28',
    ]);
  });

  it('respeta endsOn', () => {
    const rule = {
      weekdays: [0],
      intervalWeeks: 1,
      startTime: '09:00',
      startsOn: '2026-12-13',
      endsOn: '2026-12-27',
    };
    const out = occurrencesBetween(rule, BA, '2026-12-01', '2027-03-01');
    expect(out).toHaveLength(3);
  });

  it('mantiene la hora local al cambiar el horario de verano', () => {
    // Madrid pasa a horario de verano el 28/03/2027.
    const rule = {
      weekdays: [1],
      intervalWeeks: 1,
      startTime: '19:00',
      startsOn: '2027-03-22',
    };
    const out = occurrencesBetween(
      rule,
      'Europe/Madrid',
      '2027-03-22',
      '2027-03-29',
    );
    expect(out.map((d) => d.toUTC().toISO())).toEqual([
      '2027-03-22T18:00:00.000Z',
      '2027-03-29T17:00:00.000Z',
    ]);
  });

  it('calcula la fecha de la N-ésima sesión', () => {
    const rule = {
      weekdays: [1, 3],
      intervalWeeks: 1,
      startTime: '18:30',
      startsOn: '2026-12-14',
    };
    expect(nthOccurrenceDate(rule, BA, 1)).toBe('2026-12-14');
    expect(nthOccurrenceDate(rule, BA, 4)).toBe('2026-12-23');
    expect(nthOccurrenceDate({ ...rule, intervalWeeks: 2 }, BA, 3)).toBe(
      '2026-12-28',
    );
  });

  it('fechas locales', () => {
    expect(todayIn(BA, new Date('2026-12-15T02:00:00Z'))).toBe('2026-12-14');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});
