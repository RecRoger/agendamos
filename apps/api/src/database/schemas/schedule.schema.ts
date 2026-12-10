import { Schema } from 'mongoose';
import {
  HH_MM,
  type Id,
  ObjectId,
  schemaOptions,
  type Timestamps,
  withTenant,
  YYYY_MM_DD,
} from './common.js';

/** Regla de una clase semanal. Las reservas van sobre sus `sessions`. */
export interface ScheduleRule extends Timestamps {
  _id: Id;
  businessId: Id;
  activityId: Id;
  tutorId: Id;
  /** 0 = domingo, en hora del taller. */
  weekday: number;
  /** "HH:mm", hora del taller. */
  startTime: string;
  durationMin: number;
  capacity: number;
  /** "YYYY-MM-DD", fecha local de la primera sesión. */
  startsOn: string;
  endsOn?: string;
  /** Hasta dónde ya se generaron sesiones (UTC). */
  generatedUntil?: Date;
  active: boolean;
}

export const ScheduleSchema = withTenant(
  new Schema<ScheduleRule>(
    {
      activityId: { type: ObjectId, ref: 'Activity', required: true },
      tutorId: { type: ObjectId, ref: 'User', required: true },
      weekday: { type: Number, required: true, min: 0, max: 6 },
      startTime: { type: String, required: true, match: HH_MM },
      durationMin: { type: Number, required: true, min: 5, max: 24 * 60 },
      capacity: { type: Number, required: true, min: 1, max: 1000 },
      startsOn: { type: String, required: true, match: YYYY_MM_DD },
      endsOn: { type: String, match: YYYY_MM_DD },
      generatedUntil: Date,
      active: { type: Boolean, default: true },
    },
    schemaOptions,
  ),
);

ScheduleSchema.index({ businessId: 1, active: 1 });
