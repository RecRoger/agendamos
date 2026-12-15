import { Schema } from 'mongoose';
import {
  type Id,
  schemaOptions,
  type Timestamps,
  withTenant,
} from './common.js';

export const SYSTEM_TEMPLATE_KINDS = [
  'booking_confirmation',
  'booking_cancelled',
  'reminder_24h',
  'session_cancelled',
] as const;
export const TEMPLATE_KINDS = ['custom', ...SYSTEM_TEMPLATE_KINDS] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

export const TEMPLATE_CHANNELS = ['email', 'whatsapp'] as const;
export type TemplateChannel = (typeof TEMPLATE_CHANNELS)[number];

export interface Template extends Timestamps {
  _id: Id;
  businessId: Id;
  name: string;
  kind: TemplateKind;
  /** true para las de sistema: editables, no borrables. */
  isSystem: boolean;
  channels: TemplateChannel[];
  subject?: string;
  body: string;
  active: boolean;
}

export const TemplateSchema = withTenant(
  new Schema<Template>(
    {
      name: { type: String, required: true, trim: true, maxlength: 120 },
      kind: { type: String, enum: TEMPLATE_KINDS, required: true },
      isSystem: { type: Boolean, required: true },
      channels: {
        type: [{ type: String, enum: TEMPLATE_CHANNELS }],
        validate: (v: string[]) => v.length > 0,
      },
      subject: { type: String, maxlength: 200 },
      body: { type: String, required: true, maxlength: 5000 },
      active: { type: Boolean, default: true },
    },
    schemaOptions,
  ),
);

// Una sola plantilla de cada tipo de sistema por negocio.
TemplateSchema.index(
  { businessId: 1, kind: 1 },
  { unique: true, partialFilterExpression: { isSystem: true } },
);
TemplateSchema.index({ businessId: 1, active: 1 });
