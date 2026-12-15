import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { DateTime } from 'luxon';
import type { Model } from 'mongoose';
import { isDuplicateKey } from '../common/mongo-errors.js';
import {
  type Business,
  type ClassSession,
  M,
  type ScheduleRule,
} from '../database/models.js';
import { addDays, occurrencesBetween, todayIn } from './recurrence.js';

type BusinessRules = Pick<Business, 'timezone' | 'rules'>;

/**
 * Crea las sesiones de las series hasta `hoy + weeksAhead`.
 * `generatedUntil` guarda el inicio (local) del primer día todavía no
 * generado. Además, cada sesión guarda su `occurrenceDate`: nunca se crea
 * una segunda sesión para la misma fecha de la regla, aunque la primera se
 * haya movido o cancelado a mano. El índice único `{ scheduleId, startAt }`
 * evita duplicados si dos procesos generan a la vez.
 */
@Injectable()
export class SessionGenerator {
  private readonly logger = new Logger(SessionGenerator.name);

  constructor(
    @InjectModel(M.Schedule) private readonly schedules: Model<ScheduleRule>,
    @InjectModel(M.Session) private readonly sessions: Model<ClassSession>,
    @InjectModel(M.Business) private readonly businesses: Model<Business>,
  ) {}

  /** Genera lo que falta de una serie. Devuelve cuántas sesiones creó. */
  async generate(
    schedule: ScheduleRule,
    business: BusinessRules,
    now = new Date(),
    opts: { fromToday?: boolean } = {},
  ): Promise<number> {
    const zone = business.timezone;
    const today = todayIn(zone, now);
    const horizon = addDays(today, business.rules.weeksAhead * 7);
    // `fromToday`: después de cambiar la regla se revisa todo el futuro.
    const pending =
      schedule.generatedUntil && !opts.fromToday
        ? DateTime.fromJSDate(schedule.generatedUntil, { zone }).toISODate()!
        : schedule.startsOn;
    const from = pending > today ? pending : today;
    if (from > horizon) return 0;

    const starts = occurrencesBetween(schedule, zone, from, horizon).filter(
      (d) => d.toJSDate() > now,
    );
    const created = await this.insert(schedule, zone, starts);

    await this.schedules.updateOne(
      { _id: schedule._id, businessId: schedule.businessId },
      {
        generatedUntil: DateTime.fromISO(addDays(horizon, 1), {
          zone,
        }).toJSDate(),
      },
    );
    return created;
  }

  /** Job diario: todas las series activas de todos los negocios. */
  async generateAll(now = new Date()): Promise<number> {
    const rules = await this.schedules
      .find({ active: true })
      .setOptions({ skipTenant: true })
      .lean();
    const ids = [...new Set(rules.map((r) => r.businessId.toString()))];
    const businesses = new Map(
      (
        await this.businesses
          .find({ _id: { $in: ids } })
          .select('timezone rules')
          .lean()
      ).map((b) => [b._id.toString(), b]),
    );

    let total = 0;
    for (const rule of rules) {
      const business = businesses.get(rule.businessId.toString());
      if (!business) continue;
      try {
        total += await this.generate(rule, business, now);
      } catch (err) {
        this.logger.error(`Serie ${rule._id.toString()}: ${String(err)}`);
      }
    }
    return total;
  }

  private async insert(
    schedule: ScheduleRule,
    zone: string,
    starts: DateTime[],
  ) {
    if (starts.length === 0) return 0;
    // Fechas de la regla que ya tienen sesión (en cualquier estado).
    const taken = new Set(
      (
        await this.sessions
          .find({ businessId: schedule.businessId, scheduleId: schedule._id })
          .select('occurrenceDate startAt')
          .lean()
      ).map(
        (s) =>
          s.occurrenceDate ??
          DateTime.fromJSDate(s.startAt, { zone }).toISODate(),
      ),
    );
    const docs = starts
      .filter((d) => !taken.has(d.toISODate()))
      .map((d) => {
        const startAt = d.toJSDate();
        return {
          businessId: schedule.businessId,
          activityId: schedule.activityId,
          scheduleId: schedule._id,
          occurrenceDate: d.toISODate()!,
          ...(schedule.tutorId ? { tutorId: schedule.tutorId } : {}),
          startAt,
          endAt: new Date(startAt.getTime() + schedule.durationMin * 60_000),
          capacity: schedule.capacity,
          published: schedule.published,
          ...(schedule.note ? { note: schedule.note } : {}),
        };
      });
    if (docs.length === 0) return 0;
    try {
      const inserted = await this.sessions.insertMany(docs, { ordered: false });
      return inserted.length;
    } catch (err) {
      // Otro proceso generó alguna a la vez: las demás quedaron insertadas.
      if (isDuplicateKey(err)) {
        const e = err as { insertedDocs?: unknown[] };
        return e.insertedDocs?.length ?? 0;
      }
      throw err;
    }
  }
}
