import {
  type ActivityDto,
  type ActivityOverview,
  type ActivityPlanResult,
  type ApiError,
  type AuthResponse,
  type BusinessDto,
  type BusinessPageDto,
  GALLERY_LAYOUTS,
  type PageImage,
  type PublicActivity,
  type PublicBusiness,
  type HealthResponse,
  type InvitationInfo,
  type MeResponse,
  type RefreshResponse,
  type ScheduleCreated,
  type ScheduleDto,
  type ScheduleUpdated,
  type SessionCancelled,
  type SessionDto,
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
      instagram: z.string().optional(),
      whatsapp: z.string().optional(),
    }),
    currency: z.string().meta({ example: 'ARS' }),
    plan: z.object({
      code: z.string(),
      trialEndsAt: z.iso.datetime().optional(),
    }),
  }) satisfies z.ZodType<BusinessDto>,
  'Business',
  'Negocio.',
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

// ---- Agenda ----

export const ActivitySchema = named(
  z.object({
    id: objectId,
    name: z.string(),
    description: z.string().optional(),
    durationMin: z.number().int(),
    defaultCapacity: z.number().int(),
    price: z.number().int().optional().describe('Centavos'),
    color: z.string().optional().meta({ example: '#3566E0' }),
    active: z.boolean(),
  }) satisfies z.ZodType<ActivityDto>,
  'Activity',
);

export const ActivityListSchema = named(
  z.object({ items: z.array(ActivitySchema) }),
  'ActivityList',
);

export const ScheduleSchema = named(
  z.object({
    id: objectId,
    activityId: objectId,
    tutorId: objectId.nullable(),
    weekdays: z.array(z.number().int()).describe('0 = domingo'),
    intervalWeeks: z.union([z.literal(1), z.literal(2), z.literal(4)]),
    startTime: z.string().meta({ example: '18:30' }),
    durationMin: z.number().int(),
    capacity: z.number().int(),
    startsOn: z.string().meta({ example: '2027-03-01' }),
    endsOn: z.string().nullable(),
    published: z.boolean(),
    note: z.string().nullable(),
    active: z.boolean(),
  }) satisfies z.ZodType<ScheduleDto>,
  'Schedule',
  'Serie: regla que genera sesiones.',
);

export const ScheduleCreatedSchema = named(
  z.object({
    schedule: ScheduleSchema,
    sessionsCreated: z.number().int(),
  }) satisfies z.ZodType<ScheduleCreated>,
  'ScheduleCreated',
);

export const ScheduleUpdatedSchema = named(
  z.object({
    schedule: ScheduleSchema,
    affectedSessions: z.number().int(),
    cancelledBookings: z.number().int(),
  }) satisfies z.ZodType<ScheduleUpdated>,
  'ScheduleUpdated',
);

export const SessionSchema = named(
  z.object({
    id: objectId,
    activity: z.object({
      id: objectId,
      name: z.string(),
      color: z.string().nullable(),
    }),
    tutor: z.object({ id: objectId, name: z.string() }).nullable(),
    scheduleId: objectId.nullable().describe('null = sesión suelta'),
    startAt: z.iso.datetime(),
    endAt: z.iso.datetime(),
    capacity: z.number().int(),
    bookedCount: z.number().int(),
    status: z.enum(['scheduled', 'cancelled']),
    published: z.boolean().describe('Abierta a reservas desde el link'),
    note: z.string().nullable(),
  }) satisfies z.ZodType<SessionDto>,
  'Session',
);

export const SessionListSchema = named(
  z.object({ items: z.array(SessionSchema) }),
  'SessionList',
);

export const SessionCancelledSchema = named(
  z.object({
    session: SessionSchema,
    cancelledBookings: z.number().int(),
  }) satisfies z.ZodType<SessionCancelled>,
  'SessionCancelled',
);

export const ActivityPlanResultSchema = named(
  z.object({
    schedules: z.array(ScheduleSchema),
    affectedSessions: z.number().int(),
    cancelledBookings: z.number().int(),
  }) satisfies z.ZodType<ActivityPlanResult>,
  'ActivityPlanResult',
);

export const ActivityOverviewListSchema = named(
  z.object({
    items: z.array(
      z.object({
        activity: ActivitySchema,
        schedules: z.array(
          ScheduleSchema.extend({ tutorName: z.string().nullable() }),
        ),
        people: z.array(z.object({ id: objectId, name: z.string() })),
      }) satisfies z.ZodType<ActivityOverview>,
    ),
  }),
  'ActivityOverviewList',
);

// ---- Página pública del negocio ----

export const PageImageSchema = named(
  z.object({
    id: objectId,
    url: z
      .string()
      .describe(
        'Relativa a la API: /api/v1/public/businesses/{slug}/images/{id}',
      ),
    width: z.number().int(),
    height: z.number().int(),
  }) satisfies z.ZodType<PageImage>,
  'PageImage',
  'Foto ya procesada (WebP).',
);

const PageContactSchema = z.object({
  email: z.string(),
  instagram: z.string(),
  whatsapp: z.string(),
});

const pageView = {
  subtitle: z.string(),
  bio: z.string(),
  logo: PageImageSchema.nullable(),
  hero: PageImageSchema.nullable(),
  gallery: z.array(PageImageSchema),
  galleryLayout: z.enum(GALLERY_LAYOUTS),
};

export const BusinessPageSchema = named(
  z.object({
    name: z.string(),
    slug: z.string(),
    ...pageView,
    contact: PageContactSchema,
  }) satisfies z.ZodType<BusinessPageDto>,
  'BusinessPage',
  'Lo que edita "Mi página". Texto vacío = no se muestra.',
);

export const PublicBusinessSchema = named(
  z.object({
    name: z.string(),
    slug: z.string(),
    timezone: z.string(),
    currency: z.string(),
    vocabulary: z.object({
      activity: z.string(),
      tutor: z.string(),
      student: z.string(),
      session: z.string(),
    }),
    contact: PageContactSchema,
    rules: z.object({
      cancelHoursBefore: z.number().int(),
      recoveryDays: z.number().int(),
    }),
    page: z.object(pageView),
    team: z.array(z.object({ name: z.string() })),
  }) satisfies z.ZodType<PublicBusiness>,
  'PublicBusiness',
);

export const PublicActivityListSchema = named(
  z.object({
    items: z.array(
      z.object({
        id: objectId,
        name: z.string(),
        description: z.string().optional(),
        durationMin: z.number().int(),
        defaultCapacity: z.number().int(),
        price: z.number().int().optional(),
        schedules: z.array(
          z.object({
            weekdays: z.array(z.number().int()),
            startTime: z.string(),
            durationMin: z.number().int(),
            intervalWeeks: z.number().int(),
          }),
        ),
      }) satisfies z.ZodType<PublicActivity>,
    ),
  }),
  'PublicActivityList',
);
