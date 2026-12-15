import { Schema } from 'mongoose';
import {
  ATTENDANCE_VALUES,
  type Attendance,
  BOOKING_STATUSES,
  type BookingStatus,
  PAYMENT_STATUSES,
  type PaymentStatus,
} from '@agendamos/shared';
import {
  type Id,
  ObjectId,
  schemaOptions,
  type Timestamps,
  withTenant,
} from './common.js';

export const BOOKING_SOURCES = ['public', 'staff', 'recovery'] as const;
export type BookingSource = (typeof BOOKING_SOURCES)[number];

export const CANCELLED_BY = ['student', 'staff', 'session_cancelled'] as const;
export type CancelledBy = (typeof CANCELLED_BY)[number];

export interface Payment {
  status: PaymentStatus;
  amountDue?: number;
  amountPaid: number;
  method?: string;
  paidAt?: Date;
  markedBy?: Id;
  note?: string;
}

export interface Booking extends Timestamps {
  _id: Id;
  businessId: Id;
  sessionId: Id;
  contactId: Id;
  activityId: Id;
  sessionStartAt: Date;
  status: BookingStatus;
  source: BookingSource;
  accessTokenHash: string;
  cancelledAt?: Date;
  cancelledBy?: CancelledBy;
  cancelledInTime?: boolean;
  recoverableUntil?: Date;
  recoveredByBookingId?: Id;
  recoveredFromBookingId?: Id;
  attendance: Attendance;
  attendanceMarkedBy?: Id;
  attendanceMarkedAt?: Date;
  payment: Payment;
}

const cents = { type: Number, min: 0, validate: Number.isInteger };

export const BookingSchema = withTenant(
  new Schema<Booking>(
    {
      sessionId: { type: ObjectId, ref: 'Session', required: true },
      contactId: { type: ObjectId, ref: 'Contact', required: true },
      activityId: { type: ObjectId, ref: 'Activity', required: true },
      sessionStartAt: { type: Date, required: true },
      status: { type: String, enum: BOOKING_STATUSES, default: 'confirmed' },
      source: { type: String, enum: BOOKING_SOURCES, required: true },
      accessTokenHash: { type: String, required: true, select: false },
      cancelledAt: Date,
      cancelledBy: { type: String, enum: CANCELLED_BY },
      cancelledInTime: Boolean,
      recoverableUntil: Date,
      recoveredByBookingId: { type: ObjectId, ref: 'Booking' },
      recoveredFromBookingId: { type: ObjectId, ref: 'Booking' },
      attendance: {
        type: String,
        enum: [...ATTENDANCE_VALUES, null],
        default: null,
      },
      attendanceMarkedBy: { type: ObjectId, ref: 'User' },
      attendanceMarkedAt: Date,
      payment: {
        status: { type: String, enum: PAYMENT_STATUSES, default: 'pending' },
        amountDue: cents,
        amountPaid: { ...cents, default: 0 },
        method: { type: String, maxlength: 60 },
        paidAt: Date,
        markedBy: { type: ObjectId, ref: 'User' },
        note: { type: String, maxlength: 500 },
      },
    },
    schemaOptions,
  ),
);

// Regla del proyecto: una reserva por sesión y contacto (se reactiva si se cancela).
BookingSchema.index({ sessionId: 1, contactId: 1 }, { unique: true });
BookingSchema.index({ accessTokenHash: 1 }, { unique: true });
BookingSchema.index({ businessId: 1, sessionId: 1, status: 1 });
BookingSchema.index({ businessId: 1, contactId: 1, sessionStartAt: -1 });
BookingSchema.index({
  businessId: 1,
  contactId: 1,
  activityId: 1,
  recoverableUntil: 1,
});
BookingSchema.index({ businessId: 1, 'payment.status': 1, sessionStartAt: 1 });
// Job de recordatorios (consulta de sistema sobre todos los negocios).
BookingSchema.index({ status: 1, sessionStartAt: 1 });
