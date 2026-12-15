import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type {
  ActivityOverview,
  ActivityPlan,
  ActivityPlanResult,
  SchedulePatch,
} from '@agendamos/shared';
import type { Model, Types } from 'mongoose';
import {
  type Activity,
  type Booking,
  type Business,
  type Contact,
  M,
  type ScheduleRule,
  type User,
} from '../database/models.js';
import { toActivityDto, toScheduleDto } from './agenda.dto.js';
import { fieldError } from './agenda.zod.js';
import { addDays, todayIn } from './recurrence.js';
import { ScheduleOps } from './schedule-ops.js';

const sorted = (v: number[]) => [...v].sort((x, y) => x - y);
const sameDays = (a: number[], b: number[]) =>
  sorted(a).join() === sorted(b).join();

/**
 * Horarios de una actividad: una serie activa por cada hora distinta, todas
 * con la misma frecuencia, fin y responsable. Duración y cupo, los de la
 * actividad.
 */
@Injectable()
export class ActivityPlans {
  constructor(
    @InjectModel(M.Activity) private readonly activities: Model<Activity>,
    @InjectModel(M.Schedule) private readonly schedules: Model<ScheduleRule>,
    @InjectModel(M.Booking) private readonly bookings: Model<Booking>,
    @InjectModel(M.Contact) private readonly contacts: Model<Contact>,
    @InjectModel(M.User) private readonly users: Model<User>,
    private readonly series: ScheduleOps,
  ) {}

  active(businessId: Types.ObjectId, activityId: Types.ObjectId) {
    return this.schedules
      .find({ businessId, activityId, active: true })
      .sort({ startTime: 1, createdAt: 1 })
      .lean();
  }

  /**
   * Deja las series de la actividad como dice el plan: actualiza las que
   * coinciden por hora, termina las que sobran y crea las nuevas.
   * `tutor`: el responsable ya validado (undefined = sin responsable).
   */
  async save(
    business: Business,
    activity: Activity,
    plan: ActivityPlan,
    tutor: User | undefined,
  ): Promise<ActivityPlanResult> {
    const businessId = business._id;
    const today = todayIn(business.timezone);
    if (plan.endsOn !== null && plan.endsOn < today) {
      throw fieldError('endsOn', 'Elegí una fecha desde hoy');
    }

    const groups = new Map<string, number[]>();
    for (const s of plan.slots) {
      groups.set(s.startTime, [...(groups.get(s.startTime) ?? []), s.weekday]);
    }
    const existing = await this.active(businessId, activity._id);
    const byTime = new Map<string, ScheduleRule>();
    const extra: ScheduleRule[] = [];
    for (const s of existing) {
      if (groups.has(s.startTime) && !byTime.has(s.startTime)) {
        byTime.set(s.startTime, s);
      } else {
        extra.push(s);
      }
    }
    // Validar antes de escribir nada.
    for (const s of byTime.values()) {
      if (s.capacity !== activity.defaultCapacity) {
        await this.series.assertCapacity(
          businessId,
          s._id,
          activity.defaultCapacity,
        );
      }
    }

    let affected = 0;
    let cancelledBookings = 0;
    const add = (r: {
      affectedSessions: number;
      cancelledBookings: number;
    }) => {
      affected += r.affectedSessions;
      cancelledBookings += r.cancelledBookings;
    };

    for (const s of extra) {
      add(await this.series.end(business, s, addDays(today, -1)));
    }

    const tutorId = tutor?._id.toString() ?? null;
    for (const [startTime, weekdays] of groups) {
      const current = byTime.get(startTime);
      if (!current) {
        const res = await this.series.create(business, {
          activity,
          ...(tutor ? { tutor } : {}),
          weekdays,
          intervalWeeks: plan.intervalWeeks,
          startTime,
          startsOn: today,
          ...(plan.endsOn ? { endsOn: plan.endsOn } : {}),
        });
        affected += res.sessionsCreated;
        continue;
      }

      let schedule = current;
      const patch: Omit<SchedulePatch, 'tutorId'> = {};
      if (!sameDays(current.weekdays, weekdays)) patch.weekdays = weekdays;
      if (current.intervalWeeks !== plan.intervalWeeks) {
        patch.intervalWeeks = plan.intervalWeeks;
      }
      if (current.durationMin !== activity.durationMin) {
        patch.durationMin = activity.durationMin;
      }
      if (current.capacity !== activity.defaultCapacity) {
        patch.capacity = activity.defaultCapacity;
      }
      const tutorChanged = (current.tutorId?.toString() ?? null) !== tutorId;
      if (Object.keys(patch).length || tutorChanged) {
        const res = await this.series.update(
          business,
          current,
          patch,
          tutorChanged ? (tutor ?? null) : undefined,
        );
        add(res);
        schedule = res.schedule;
      }
      if ((schedule.endsOn ?? null) !== plan.endsOn) {
        add(await this.series.end(business, schedule, plan.endsOn));
      }
    }

    const schedules = await this.active(businessId, activity._id);
    return {
      schedules: schedules.map(toScheduleDto),
      affectedSessions: affected,
      cancelledBookings,
    };
  }

  /** Termina todas las series activas (al archivar la actividad). */
  async endAll(business: Business, activity: Activity): Promise<void> {
    const yesterday = addDays(todayIn(business.timezone), -1);
    for (const s of await this.active(business._id, activity._id)) {
      await this.series.end(business, s, yesterday);
    }
  }

  /** Actividades con sus series activas y quiénes reservaron lo próximo. */
  async overview(
    businessId: Types.ObjectId,
    active: boolean,
  ): Promise<ActivityOverview[]> {
    const [activities, schedules, booked] = await Promise.all([
      this.activities
        .find({ businessId, active })
        .sort({ name: 1 })
        .collation({ locale: 'es' })
        .lean(),
      this.schedules
        .find({ businessId, active: true })
        .sort({ startTime: 1 })
        .lean(),
      this.bookings.aggregate<{
        _id: Types.ObjectId;
        contacts: Types.ObjectId[];
      }>([
        {
          $match: {
            businessId,
            status: 'confirmed',
            sessionStartAt: { $gt: new Date() },
          },
        },
        {
          $group: { _id: '$activityId', contacts: { $addToSet: '$contactId' } },
        },
      ]),
    ]);

    const tutorIds = [
      ...new Set(schedules.flatMap((s) => (s.tutorId ? [s.tutorId] : []))),
    ];
    const contactIds = [...new Set(booked.flatMap((b) => b.contacts))];
    const [tutors, contacts] = await Promise.all([
      this.users
        .find({ businessId, _id: { $in: tutorIds } })
        .select('name')
        .lean(),
      this.contacts
        .find({ businessId, _id: { $in: contactIds } })
        .select('name')
        .lean(),
    ]);
    const tutorName = new Map(tutors.map((u) => [u._id.toString(), u.name]));
    const contactName = new Map(
      contacts.map((c) => [c._id.toString(), c.name]),
    );
    const people = new Map(
      booked.map((b) => [
        b._id.toString(),
        b.contacts
          .map((id) => ({
            id: id.toString(),
            name: contactName.get(id.toString()) ?? '',
          }))
          .filter((p) => p.name)
          .sort((x, y) => x.name.localeCompare(y.name, 'es')),
      ]),
    );

    return activities.map((a) => {
      const id = a._id.toString();
      return {
        activity: toActivityDto(a),
        schedules: schedules
          .filter((s) => s.activityId.toString() === id)
          .map((s) => ({
            ...toScheduleDto(s),
            tutorName: s.tutorId
              ? (tutorName.get(s.tutorId.toString()) ?? null)
              : null,
          })),
        people: people.get(id) ?? [],
      };
    });
  }
}
