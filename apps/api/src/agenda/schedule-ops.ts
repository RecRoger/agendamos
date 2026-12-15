import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { SchedulePatch } from '@agendamos/shared';
import { DateTime } from 'luxon';
import type { Model, Types } from 'mongoose';
import { AppError } from '../common/errors.js';
import {
  type Activity,
  type Booking,
  type Business,
  type ClassSession,
  M,
  type ScheduleRule,
  type User,
} from '../database/models.js';
import { addDays, matchesDate, todayIn } from './recurrence.js';
import { SessionGenerator } from './session-generator.js';
import { SessionOps } from './session-ops.js';

/** Resultado de un cambio sobre una serie. */
export interface SeriesChange {
  schedule: ScheduleRule;
  affectedSessions: number;
  cancelledBookings: number;
}

/** Datos para crear una serie (ya validados). */
export interface SeriesInput {
  activity: Activity;
  tutor?: User;
  weekdays: number[];
  intervalWeeks: number;
  startTime: string;
  startsOn: string;
  endsOn?: string;
  durationMin?: number;
  capacity?: number;
  published?: boolean;
  note?: string;
}

/**
 * Crear, editar y terminar series. Lo usan las series y los horarios de una
 * actividad. Los cambios se aplican a las sesiones futuras.
 */
@Injectable()
export class ScheduleOps {
  constructor(
    @InjectModel(M.Schedule) private readonly schedules: Model<ScheduleRule>,
    @InjectModel(M.Session) private readonly sessions: Model<ClassSession>,
    @InjectModel(M.Booking) private readonly bookings: Model<Booking>,
    private readonly generator: SessionGenerator,
    private readonly ops: SessionOps,
  ) {}

  async create(
    business: Business,
    input: SeriesInput,
  ): Promise<{ schedule: ScheduleRule; sessionsCreated: number }> {
    const doc = await this.schedules.create({
      businessId: business._id,
      activityId: input.activity._id,
      ...(input.tutor ? { tutorId: input.tutor._id } : {}),
      weekdays: input.weekdays,
      intervalWeeks: input.intervalWeeks,
      startTime: input.startTime,
      startsOn: input.startsOn,
      durationMin: input.durationMin ?? input.activity.durationMin,
      capacity: input.capacity ?? input.activity.defaultCapacity,
      ...(input.endsOn ? { endsOn: input.endsOn } : {}),
      published: input.published ?? true,
      ...(input.note ? { note: input.note } : {}),
    });
    const schedule = doc.toObject();
    const sessionsCreated = await this.generator.generate(schedule, business);
    return { schedule, sessionsCreated };
  }

  /** Sesiones futuras programadas de la serie. */
  future(businessId: Types.ObjectId, scheduleId: Types.ObjectId) {
    return this.sessions
      .find({
        businessId,
        scheduleId,
        status: 'scheduled',
        startAt: { $gt: new Date() },
      })
      .lean();
  }

  /** `CAPACITY_BELOW_BOOKED` si alguna sesión futura no editada a mano no entra. */
  async assertCapacity(
    businessId: Types.ObjectId,
    scheduleId: Types.ObjectId,
    capacity: number,
  ): Promise<void> {
    const over = await this.sessions.exists({
      businessId,
      scheduleId,
      status: 'scheduled',
      isException: { $ne: true },
      startAt: { $gt: new Date() },
      bookedCount: { $gt: capacity },
    });
    if (over) {
      throw new AppError(
        'CAPACITY_BELOW_BOOKED',
        'Hay sesiones con más reservas que el cupo nuevo',
      );
    }
  }

  /**
   * Edita la serie y sus sesiones futuras no editadas a mano (`published`, en
   * todas). Las fechas que dejan de corresponder se quitan.
   * `tutor`: undefined no cambia, null lo quita.
   */
  async update(
    business: Business,
    current: ScheduleRule,
    body: Omit<SchedulePatch, 'tutorId'>,
    tutor: User | null | undefined,
  ): Promise<SeriesChange> {
    const businessId = business._id;
    const zone = business.timezone;
    const now = new Date();
    if (body.capacity !== undefined) {
      await this.assertCapacity(businessId, current._id, body.capacity);
    }
    const future = await this.future(businessId, current._id);
    const regular = future.filter((s) => !s.isException);

    const { note, ...rest } = body;
    const unset: Record<string, 1> = {};
    if (tutor === null) unset.tutorId = 1;
    if (note === '') unset.note = 1;
    const schedule = (await this.schedules
      .findOneAndUpdate(
        { _id: current._id, businessId },
        {
          $set: {
            ...rest,
            ...(tutor ? { tutorId: tutor._id } : {}),
            ...(note ? { note } : {}),
          },
          ...(Object.keys(unset).length ? { $unset: unset } : {}),
        },
        { returnDocument: 'after', runValidators: true },
      )
      .lean())!;

    let affected = 0;
    if (body.published !== undefined) {
      const res = await this.sessions.updateMany(
        {
          businessId,
          _id: { $in: future.map((s) => s._id) },
          published: { $ne: body.published },
        },
        { $set: { published: body.published } },
      );
      affected += res.modifiedCount;
    }

    const ruleChanged =
      body.weekdays !== undefined ||
      body.intervalWeeks !== undefined ||
      body.startTime !== undefined;
    const timeChanged =
      body.startTime !== undefined || body.durationMin !== undefined;
    const toRemove: Types.ObjectId[] = [];

    for (const s of regular) {
      const date =
        s.occurrenceDate ??
        DateTime.fromJSDate(s.startAt, { zone }).toISODate()!;
      if (ruleChanged && !matchesDate(schedule, zone, date)) {
        toRemove.push(s._id);
        continue;
      }
      const $set: Record<string, unknown> = {};
      if (timeChanged) {
        const startAt = DateTime.fromISO(`${date}T${schedule.startTime}`, {
          zone,
        }).toJSDate();
        $set.startAt = startAt;
        $set.endAt = new Date(
          startAt.getTime() + schedule.durationMin * 60_000,
        );
      }
      if (body.capacity !== undefined) $set.capacity = body.capacity;
      if (tutor) $set.tutorId = tutor._id;
      if (note) $set.note = note;
      const hasUnset = Object.keys(unset).length > 0;
      if (!Object.keys($set).length && !hasUnset) continue;
      await this.sessions.updateOne(
        { _id: s._id, businessId },
        { $set, ...(hasUnset ? { $unset: unset } : {}) },
      );
      if ($set.startAt) {
        await this.bookings.updateMany(
          { businessId, sessionId: s._id },
          { $set: { sessionStartAt: $set.startAt } },
        );
      }
      affected++;
    }

    const removed = await this.ops.cancel(
      businessId,
      toRemove,
      business.rules.recoveryDays,
      { deleteUnbooked: true },
    );
    affected += removed.cancelled + removed.deleted;
    if (ruleChanged) {
      affected += await this.generator.generate(schedule, business, now, {
        fromToday: true,
      });
    }
    return {
      schedule,
      affectedSessions: affected,
      cancelledBookings: removed.cancelledBookings,
    };
  }

  /**
   * Fija la última fecha (null = sin fin). Las sesiones posteriores se quitan;
   * una fecha más adelante (o null) la extiende. Antes de hoy, la termina.
   */
  async end(
    business: Business,
    current: ScheduleRule,
    endsOn: string | null,
  ): Promise<SeriesChange> {
    const businessId = business._id;
    const zone = business.timezone;
    const today = todayIn(zone);
    const active = endsOn === null || endsOn >= today;
    const schedule = (await this.schedules
      .findOneAndUpdate(
        { _id: current._id, businessId },
        endsOn === null
          ? { $set: { active }, $unset: { endsOn: 1 } }
          : { $set: { endsOn, active } },
        { returnDocument: 'after' },
      )
      .lean())!;

    const now = new Date();
    let removed = { cancelled: 0, deleted: 0, cancelledBookings: 0 };
    if (endsOn !== null) {
      const after = DateTime.fromISO(addDays(endsOn, 1), { zone }).toJSDate();
      const later = await this.sessions
        .find({
          businessId,
          scheduleId: current._id,
          status: 'scheduled',
          startAt: { $gte: after > now ? after : now },
        })
        .select('_id')
        .lean();
      removed = await this.ops.cancel(
        businessId,
        later.map((s) => s._id),
        business.rules.recoveryDays,
        { deleteUnbooked: true },
      );
    }
    const created = schedule.active
      ? await this.generator.generate(schedule, business, now, {
          fromToday: true,
        })
      : 0;
    return {
      schedule,
      affectedSessions: removed.cancelled + removed.deleted + created,
      cancelledBookings: removed.cancelledBookings,
    };
  }
}
