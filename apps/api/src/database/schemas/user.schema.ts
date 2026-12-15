import { Schema } from 'mongoose';
import { USER_ROLES, type UserRole } from '@agendamos/shared';
import {
  type Id,
  schemaOptions,
  type Timestamps,
  withTenant,
} from './common.js';

export const USER_STATUSES = ['invited', 'active', 'disabled'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export interface User extends Timestamps {
  _id: Id;
  businessId: Id;
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  passwordHash?: string;
  inviteTokenHash?: string;
  inviteExpiresAt?: Date;
  resetTokenHash?: string;
  resetExpiresAt?: Date;
  tokenVersion: number;
  phone?: string;
}

export const UserSchema = withTenant(
  new Schema<User>(
    {
      email: { type: String, required: true, lowercase: true, trim: true },
      name: { type: String, required: true, trim: true, maxlength: 120 },
      role: { type: String, enum: USER_ROLES, required: true },
      status: { type: String, enum: USER_STATUSES, required: true },
      // `select: false`: los hashes nunca salen salvo que se pidan explícitamente.
      passwordHash: { type: String, select: false },
      inviteTokenHash: { type: String, select: false },
      inviteExpiresAt: Date,
      resetTokenHash: { type: String, select: false },
      resetExpiresAt: Date,
      tokenVersion: { type: Number, default: 0 },
      phone: String,
    },
    schemaOptions,
  ),
);

// Un usuario pertenece a un solo negocio en el MVP: email único global.
UserSchema.index({ email: 1 }, { unique: true });
UserSchema.index({ businessId: 1, role: 1 });
UserSchema.index(
  { inviteTokenHash: 1 },
  {
    unique: true,
    partialFilterExpression: { inviteTokenHash: { $type: 'string' } },
  },
);
UserSchema.index(
  { resetTokenHash: 1 },
  {
    unique: true,
    partialFilterExpression: { resetTokenHash: { $type: 'string' } },
  },
);
