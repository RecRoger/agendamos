import { Schema } from 'mongoose';
import { isValidTimezone } from '../../common/zod.pipe.js';
import { type Id, ObjectId, schemaOptions, type Timestamps } from './common.js';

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

export const GALLERY_LAYOUTS = ['collage', 'carousel'] as const;
export type GalleryLayout = (typeof GALLERY_LAYOUTS)[number];
export const GALLERY_MAX = 12;

/** Contenido de la página pública (docs/modelo-datos.md). */
export interface BusinessPage {
  subtitle?: string;
  bio?: string;
  logoId?: Id;
  heroId?: Id;
  gallery: Id[];
  galleryLayout: GalleryLayout;
}

export interface BusinessContact {
  email?: string;
  phone?: string;
  address?: string;
  instagram?: string;
  whatsapp?: string;
}

export interface Business extends Timestamps {
  _id: Id;
  name: string;
  slug: string;
  timezone: string;
  vocabulary: Vocabulary;
  rules: BusinessRules;
  contact: BusinessContact;
  page?: BusinessPage;
  currency: string;
  plan: { code: string; trialEndsAt?: Date };
}

// Sin businessId ni plugin de negocio: es la raíz de cada negocio.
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
      validate: {
        validator: isValidTimezone,
        message: 'Zona horaria inválida',
      },
    },
    vocabulary: {
      activity: { type: String, default: 'actividad' },
      tutor: { type: String, default: 'profe' },
      student: { type: String, default: 'alumno' },
      session: { type: String, default: 'sesión' },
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
      instagram: { type: String, maxlength: 200 },
      whatsapp: { type: String, maxlength: 200 },
    },
    page: {
      subtitle: { type: String, trim: true, maxlength: 90 },
      bio: { type: String, trim: true, maxlength: 500 },
      logoId: { type: ObjectId, ref: 'Image' },
      heroId: { type: ObjectId, ref: 'Image' },
      gallery: {
        type: [{ type: ObjectId, ref: 'Image' }],
        default: [],
        validate: {
          validator: (v: unknown[]) => v.length <= GALLERY_MAX,
          message: `Hasta ${GALLERY_MAX} fotos`,
        },
      },
      galleryLayout: {
        type: String,
        enum: GALLERY_LAYOUTS,
        default: 'collage',
      },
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
