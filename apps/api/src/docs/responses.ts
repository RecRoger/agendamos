import {
  type ApiError,
  type AuthResponse,
  type BusinessDto,
  type HealthResponse,
  type InvitationInfo,
  type MeResponse,
  type RefreshResponse,
  USER_ROLES,
  type UserDto,
} from '@agendamos/shared';
import { z } from 'zod';
import { named } from './registry.js';

// Esquemas de las respuestas, solo para documentar. `satisfies` hace que
// TypeScript avise si se desalinean de los tipos de @agendamos/shared.

const objectId = z
  .string()
  .regex(/^[a-f0-9]{24}$/)
  .describe('ObjectId');

export const ApiErrorSchema = named(
  z.object({
    error: z.object({
      code: z.string().meta({ example: 'VALIDATION_ERROR' }),
      message: z.string(),
      details: z.record(z.string(), z.unknown()).optional(),
    }),
  }) satisfies z.ZodType<ApiError>,
  'ApiError',
  'Formato único de error. `code` es estable; `message` es para mostrar.',
);

export const HealthSchema = named(
  z.object({
    status: z.literal('ok'),
    mongo: z.literal('up'),
  }) satisfies z.ZodType<HealthResponse>,
  'Health',
);

export const UserSchema = named(
  z.object({
    id: objectId,
    businessId: objectId,
    email: z.email(),
    name: z.string(),
    role: z.enum(USER_ROLES),
    status: z.enum(['invited', 'active', 'disabled']),
    phone: z.string().optional(),
  }) satisfies z.ZodType<UserDto>,
  'User',
  'Dueño/a o tutor/a. Nunca incluye contraseña ni tokens.',
);

export const UserListSchema = named(
  z.object({ items: z.array(UserSchema) }),
  'UserList',
);

export const BusinessSchema = named(
  z.object({
    id: objectId,
    name: z.string(),
    slug: z.string().describe('Base del link público /t/{slug}'),
    timezone: z.string().meta({ example: 'America/Argentina/Buenos_Aires' }),
    vocabulary: z.object({
      activity: z.string(),
      tutor: z.string(),
      student: z.string(),
      session: z.string(),
    }),
    rules: z.object({
      cancelHoursBefore: z.number().int(),
      recoveryDays: z.number().int(),
      weeksAhead: z.number().int(),
      bookingCloseHoursBefore: z.number().int(),
    }),
    contact: z.object({
      email: z.string().optional(),
      phone: z.string().optional(),
      address: z.string().optional(),
    }),
    currency: z.string().meta({ example: 'ARS' }),
    plan: z.object({
      code: z.string(),
      trialEndsAt: z.iso.datetime().optional(),
    }),
  }) satisfies z.ZodType<BusinessDto>,
  'Business',
  'Taller.',
);

export const AuthResponseSchema = named(
  z.object({
    accessToken: z
      .string()
      .describe('JWT de 15 minutos. Mandar como `Authorization: Bearer`'),
    user: UserSchema,
    business: BusinessSchema.optional().describe('Solo en signup'),
  }) satisfies z.ZodType<AuthResponse>,
  'AuthResponse',
  'Además setea la cookie httpOnly `refresh_token`.',
);

export const RefreshResponseSchema = named(
  z.object({ accessToken: z.string() }) satisfies z.ZodType<RefreshResponse>,
  'RefreshResponse',
);

export const MeResponseSchema = named(
  z.object({
    user: UserSchema,
    business: BusinessSchema,
  }) satisfies z.ZodType<MeResponse>,
  'MeResponse',
);

export const InvitationInfoSchema = named(
  z.object({
    email: z.email(),
    name: z.string(),
    businessName: z.string(),
    role: z.enum(USER_ROLES),
  }) satisfies z.ZodType<InvitationInfo>,
  'InvitationInfo',
);
