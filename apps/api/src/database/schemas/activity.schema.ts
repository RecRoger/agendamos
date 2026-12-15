import { Schema } from 'mongoose';
import {
  type Id,
  schemaOptions,
  type Timestamps,
  withTenant,
} from './common.js';

export interface Activity extends Timestamps {
  _id: Id;
  businessId: Id;
  name: string;
  description?: string;
  durationMin: number;
  defaultCapacity: number;
  /** Centavos. */
  price?: number;
  color?: string;
  active: boolean;
}

export const ActivitySchema = withTenant(
  new Schema<Activity>(
    {
      name: { type: String, required: true, trim: true, maxlength: 120 },
      description: { type: String, maxlength: 2000 },
      durationMin: { type: Number, required: true, min: 5, max: 24 * 60 },
      defaultCapacity: { type: Number, required: true, min: 1, max: 1000 },
      price: { type: Number, min: 0, validate: Number.isInteger },
      color: { type: String, match: /^#[0-9a-f]{6}$/i },
      active: { type: Boolean, default: true },
    },
    schemaOptions,
  ),
);

ActivitySchema.index({ businessId: 1, active: 1 });
