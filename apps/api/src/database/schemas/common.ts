import { Schema, Types } from 'mongoose';
import { tenantPlugin } from '../../common/tenant.plugin.js';

export const { ObjectId } = Schema.Types;
export type Id = Types.ObjectId;

export const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const YYYY_MM_DD = /^\d{4}-\d{2}-\d{2}$/;
export const E164 = /^\+[1-9]\d{6,14}$/;

/** Campo `businessId` obligatorio + plugin de filtro por negocio. */
export function withTenant<T extends Schema>(schema: T): T {
  schema.add({
    businessId: {
      type: ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
    },
  });
  schema.plugin(tenantPlugin);
  return schema;
}

export const schemaOptions = {
  timestamps: true,
  versionKey: false,
  strict: 'throw',
} as const;

export interface Timestamps {
  createdAt: Date;
  updatedAt: Date;
}
