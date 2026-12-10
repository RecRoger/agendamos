import { Schema } from 'mongoose';
import { isValidTimezone } from '../../common/zod.pipe.js';
import { type Id, schemaOptions, type Timestamps } from './common.js';

export interface Vocabulary {
  activity: string;
  tutor: string;
  student: string;
  session: string;
}

export interface BusinessRules {
  cancelHoursBefore: number;
  recoveryDays: number;
  weeksAhead: number;
  bookingCloseHoursBefore: number;
}

export interface Business extends Timestamps {
  _id: Id;
  name: string;
  slug: string;
  timezone: string;
  vocabulary: Vocabulary;
  rules: BusinessRules;
  contact: { email?: string; phone?: string; address?: string };
  currency: string;
  plan: { code: string; trialEndsAt?: Date };
}

// Sin businessId ni plugin de taller: es la raíz de cada taller.
export const BusinessSchema = new Schema<Business>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: {
      type: String,
      required: true,
      lowercase: true,
      match: /^[a-z0-9]+(-[a-z0-9]+)*$/,
      maxlength: 60,
    },
    timezone: {
      type: String,
      required: true,
      validate: { validator: isValidTimezone, message: 'Zona horaria inválida' },
    },
    vocabulary: {
      activity: { type: String, default: 'clase' },
      tutor: { type: String, default: 'profe' },
      student: { type: String, default: 'alumno' },
      session: { type: String, default: 'clase' },
    },
    rules: {
      cancelHoursBefore: { type: Number, default: 24, min: 0 },
      recoveryDays: { type: Number, default: 30, min: 0 },
      weeksAhead: { type: Number, default: 8, min: 1, max: 26 },
      bookingCloseHoursBefore: { type: Number, default: 0, min: 0 },
    },
    contact: {
      email: { type: String, lowercase: true, trim: true },
      phone: String,
      address: String,
    },
    currency: { type: String, default: 'ARS', match: /^[A-Z]{3}$/ },
    plan: {
      code: { type: String, default: 'trial' },
      trialEndsAt: Date,
    },
  },
  schemaOptions,
);

BusinessSchema.index({ slug: 1 }, { unique: true });
