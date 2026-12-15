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

/** Regla de una sesión semanal. Las reservas van sobre sus `sessions`. */
export interface ScheduleRule extends Timestamps {
  _id: Id;
  businessId: Id;
  activityId: Id;
  tutorId?: Id;
  /** 0 = domingo, en hora del negocio. Al menos uno. */
  weekdays: number[];
  /** Cada cuántas semanas se repite (1, 2 o 4). */
  intervalWeeks: number;
  /** "HH:mm", hora del negocio. */
  startTime: string;
  durationMin: number;
  capacity: number;
  /** "YYYY-MM-DD", fecha local de la primera sesión. */
  startsOn: string;
  endsOn?: string;
  /** Hasta dónde ya se generaron sesiones (UTC). */
  generatedUntil?: Date;
  /** Abierta a reserva desde el link público. */
  published: boolean;
  /** Se copia a cada sesión generada. */
  note?: string;
  active: boolean;
}

export const ScheduleSchema = withTenant(
  new Schema<ScheduleRule>(
    {
      activityId: { type: ObjectId, ref: 'Activity', required: true },
      tutorId: { type: ObjectId, ref: 'User' },
      weekdays: {
        type: [{ type: Number, min: 0, max: 6 }],
        validate: (v: number[]) => v.length > 0 && new Set(v).size === v.length,
      },
      intervalWeeks: { type: Number, enum: [1, 2, 4], default: 1 },
      startTime: { type: String, required: true, match: HH_MM },
      durationMin: { type: Number, required: true, min: 5, max: 24 * 60 },
      capacity: { type: Number, required: true, min: 1, max: 1000 },
      startsOn: { type: String, required: true, match: YYYY_MM_DD },
      endsOn: { type: String, match: YYYY_MM_DD },
      generatedUntil: Date,
      published: { type: Boolean, default: true },
      note: { type: String, maxlength: 500 },
      active: { type: Boolean, default: true },
    },
    schemaOptions,
  ),
);

ScheduleSchema.index({ businessId: 1, active: 1 });
