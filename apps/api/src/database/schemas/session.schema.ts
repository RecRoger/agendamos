import { Schema } from 'mongoose';
import { type Id, ObjectId, schemaOptions, type Timestamps, withTenant } from './common.js';

export const SESSION_STATUSES = ['scheduled', 'cancelled'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

/** Ocurrencia concreta: de una regla semanal o una clase suelta (sin scheduleId). */
export interface ClassSession extends Timestamps {
  _id: Id;
  businessId: Id;
  activityId: Id;
  scheduleId?: Id;
  tutorId: Id;
  startAt: Date;
  endAt: Date;
  capacity: number;
  bookedCount: number;
  status: SessionStatus;
  /** Editada a mano: la regla ya no la pisa. */
  isException: boolean;
  note?: string;
}

export const SessionSchema = withTenant(
  new Schema<ClassSession>(
    {
      activityId: { type: ObjectId, ref: 'Activity', required: true },
      scheduleId: { type: ObjectId, ref: 'Schedule' },
      tutorId: { type: ObjectId, ref: 'User', required: true },
      startAt: { type: Date, required: true },
      endAt: { type: Date, required: true },
      capacity: { type: Number, required: true, min: 1, max: 1000 },
      bookedCount: { type: Number, default: 0, min: 0 },
      status: { type: String, enum: SESSION_STATUSES, default: 'scheduled' },
      isException: { type: Boolean, default: false },
      note: { type: String, maxlength: 500 },
    },
    schemaOptions,
  ),
);

SessionSchema.index({ businessId: 1, startAt: 1 });
SessionSchema.index({ businessId: 1, tutorId: 1, startAt: 1 });
SessionSchema.index({ businessId: 1, activityId: 1, startAt: 1 });
// Generación idempotente de sesiones de una regla.
SessionSchema.index(
  { scheduleId: 1, startAt: 1 },
  { unique: true, partialFilterExpression: { scheduleId: { $type: 'objectId' } } },
);
