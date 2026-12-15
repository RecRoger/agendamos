import { Schema } from 'mongoose';
import {
  E164,
  type Id,
  schemaOptions,
  type Timestamps,
  withTenant,
} from './common.js';

export const CONSENT_SOURCES = ['public_booking', 'staff'] as const;
export type ConsentSource = (typeof CONSENT_SOURCES)[number];

export interface Contact extends Timestamps {
  _id: Id;
  businessId: Id;
  name: string;
  email: string;
  /** E.164, ej. +5491122334455. */
  phone: string;
  /** Etiquetas de grupo, ej. "Martes 18 h". */
  groups: string[];
  consent: {
    dataProcessing: {
      acceptedAt: Date;
      textVersion: string;
      source: ConsentSource;
    };
    messages?: {
      accepted: boolean;
      at: Date;
      textVersion: string;
      source: ConsentSource;
    };
  };
  notes?: string;
  /** Datos distintos recibidos por el link público, a aceptar o descartar. */
  pendingUpdate?: { name?: string; phone?: string; receivedAt: Date };
  isAnonymized: boolean;
  anonymizedAt?: Date;
}

const requiredUnlessAnonymized = function (this: Contact) {
  return !this.isAnonymized;
};

export const ContactSchema = withTenant(
  new Schema<Contact>(
    {
      name: {
        type: String,
        required: requiredUnlessAnonymized,
        trim: true,
        maxlength: 120,
      },
      email: {
        type: String,
        required: requiredUnlessAnonymized,
        lowercase: true,
        trim: true,
      },
      phone: { type: String, required: requiredUnlessAnonymized, match: E164 },
      groups: { type: [String], default: [] },
      consent: {
        dataProcessing: {
          acceptedAt: { type: Date, required: true },
          textVersion: { type: String, required: true },
          source: { type: String, enum: CONSENT_SOURCES, required: true },
        },
        messages: {
          type: new Schema(
            {
              accepted: { type: Boolean, required: true },
              at: { type: Date, required: true },
              textVersion: { type: String, required: true },
              source: { type: String, enum: CONSENT_SOURCES, required: true },
            },
            { _id: false },
          ),
          required: false,
        },
      },
      notes: { type: String, maxlength: 2000 },
      pendingUpdate: {
        type: new Schema(
          {
            name: String,
            phone: String,
            receivedAt: { type: Date, required: true },
          },
          { _id: false },
        ),
        required: false,
      },
      isAnonymized: { type: Boolean, default: false },
      anonymizedAt: Date,
    },
    schemaOptions,
  ),
);

// Reutilizar el contacto al reservar con el mismo email (excepto anonimizados).
ContactSchema.index(
  { businessId: 1, email: 1 },
  { unique: true, partialFilterExpression: { isAnonymized: false } },
);
ContactSchema.index({ businessId: 1, groups: 1 });
ContactSchema.index({ businessId: 1, name: 1 });
