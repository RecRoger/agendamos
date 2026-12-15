// Formas de respuesta de la API (docs/api.md).
import type { UserRole } from './enums.js';

export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface HealthResponse {
  status: 'ok';
  mongo: 'up';
}

// ---- Negocio y usuarios ----

export type UserStatus = 'invited' | 'active' | 'disabled';

export interface UserDto {
  id: string;
  businessId: string;
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  phone?: string;
}

export interface BusinessDto {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  vocabulary: {
    activity: string;
    tutor: string;
    student: string;
    session: string;
  };
  rules: {
    cancelHoursBefore: number;
    recoveryDays: number;
    weeksAhead: number;
    bookingCloseHoursBefore: number;
  };
  contact: {
    email?: string;
    phone?: string;
    address?: string;
    instagram?: string;
    whatsapp?: string;
  };
  currency: string;
  plan: { code: string; trialEndsAt?: string };
}

// ---- Página pública del negocio ----

export const IMAGE_KINDS = ['logo', 'hero', 'gallery'] as const;
export type ImageKind = (typeof IMAGE_KINDS)[number];

export const GALLERY_LAYOUTS = ['collage', 'carousel'] as const;
export type GalleryLayout = (typeof GALLERY_LAYOUTS)[number];

/** Foto ya procesada. `url` es relativa a la API (`/api/v1/public/...`). */
export interface PageImage {
  id: string;
  url: string;
  width: number;
  height: number;
}

/** Contacto que se muestra en la página. Vacío = no se muestra. */
export interface PageContact {
  email: string;
  instagram: string;
  whatsapp: string;
}

/** Lo que edita "Mi página". */
export interface BusinessPageDto {
  name: string;
  slug: string;
  subtitle: string;
  bio: string;
  logo: PageImage | null;
  hero: PageImage | null;
  gallery: PageImage[];
  galleryLayout: GalleryLayout;
  contact: PageContact;
}

export interface BusinessPageInput {
  name: string;
  subtitle: string;
  bio: string;
  logoId: string | null;
  heroId: string | null;
  gallery: string[];
  galleryLayout: GalleryLayout;
  contact: PageContact;
}

export interface PublicBusiness {
  name: string;
  slug: string;
  timezone: string;
  currency: string;
  vocabulary: BusinessDto['vocabulary'];
  contact: PageContact;
  rules: { cancelHoursBefore: number; recoveryDays: number };
  page: {
    subtitle: string;
    bio: string;
    logo: PageImage | null;
    hero: PageImage | null;
    gallery: PageImage[];
    galleryLayout: GalleryLayout;
  };
  team: { name: string }[];
}

export interface PublicActivity {
  id: string;
  name: string;
  description?: string;
  durationMin: number;
  defaultCapacity: number;
  price?: number;
  schedules: {
    weekdays: number[];
    startTime: string;
    durationMin: number;
    intervalWeeks: number;
  }[];
}

// ---- Auth ----

export interface AuthResponse {
  accessToken: string;
  user: UserDto;
  business?: BusinessDto;
}

export interface RefreshResponse {
  accessToken: string;
}

export interface MeResponse {
  user: UserDto;
  business: BusinessDto;
}

export interface InvitationInfo {
  email: string;
  name: string;
  businessName: string;
  role: UserRole;
}

// ---- Agenda: actividades, series y sesiones ----

export interface ActivityDto {
  id: string;
  name: string;
  description?: string;
  durationMin: number;
  defaultCapacity: number;
  /** Centavos. */
  price?: number;
  color?: string;
  active: boolean;
}

export interface ActivityInput {
  name: string;
  description?: string;
  durationMin: number;
  defaultCapacity: number;
  price?: number;
  color?: string;
}

export type IntervalWeeks = 1 | 2 | 4;

export interface ScheduleDto {
  id: string;
  activityId: string;
  tutorId: string | null;
  /** 0 = domingo. */
  weekdays: number[];
  intervalWeeks: IntervalWeeks;
  /** "HH:mm", hora del negocio. */
  startTime: string;
  durationMin: number;
  capacity: number;
  /** "YYYY-MM-DD", fechas locales del negocio. */
  startsOn: string;
  endsOn: string | null;
  published: boolean;
  note: string | null;
  active: boolean;
}

export interface ScheduleInput {
  activityId: string;
  tutorId?: string | null;
  weekdays: number[];
  intervalWeeks?: IntervalWeeks;
  startTime: string;
  startsOn: string;
  /** Excluyente con `occurrences`. */
  endsOn?: string;
  /** "Después de N sesiones" (2–52). El servidor calcula `endsOn`. */
  occurrences?: number;
  durationMin?: number;
  capacity?: number;
  published?: boolean;
  /** Se copia a cada sesión de la serie. */
  note?: string;
}

export interface ScheduleCreated {
  schedule: ScheduleDto;
  sessionsCreated: number;
}

export type SessionStatus = 'scheduled' | 'cancelled';

export interface SessionDto {
  id: string;
  activity: { id: string; name: string; color: string | null };
  tutor: { id: string; name: string } | null;
  scheduleId: string | null;
  /** ISO 8601 en UTC. */
  startAt: string;
  endAt: string;
  capacity: number;
  bookedCount: number;
  status: SessionStatus;
  published: boolean;
  note: string | null;
}

export interface SessionInput {
  activityId: string;
  tutorId?: string | null;
  /** ISO 8601. */
  startAt: string;
  durationMin?: number;
  capacity?: number;
  published?: boolean;
  note?: string;
}

export interface ScheduleUpdated {
  schedule: ScheduleDto;
  /** Sesiones futuras de la serie que cambiaron, se crearon o se quitaron. */
  affectedSessions: number;
  /** Reservas canceladas (con crédito) porque su sesión dejó de existir. */
  cancelledBookings: number;
}

/** Edición de una sesión. `tutorId: null` la deja sin responsable. */
export interface SessionPatch {
  tutorId?: string | null;
  /** ISO 8601. */
  startAt?: string;
  durationMin?: number;
  capacity?: number;
  published?: boolean;
  /** Vacío borra la nota. */
  note?: string;
}

export interface SessionCancelled {
  session: SessionDto;
  /** Reservas confirmadas que se cancelaron (con crédito de recuperación). */
  cancelledBookings: number;
}

/** Edición de una serie: se aplica a sus sesiones futuras no editadas a mano. */
export interface SchedulePatch {
  tutorId?: string | null;
  weekdays?: number[];
  intervalWeeks?: IntervalWeeks;
  startTime?: string;
  durationMin?: number;
  capacity?: number;
  published?: boolean;
  /** Vacío borra la nota. */
  note?: string;
}

export interface ScheduleEnd {
  /** Última fecha local con sesión. Las posteriores se cancelan. */
  endsOn: string;
}

// ---- Actividades: horarios y resumen ----

/** Un horario de la actividad: día de la semana y hora de inicio. */
export interface ActivitySlot {
  /** 0 = domingo. */
  weekday: number;
  /** "HH:mm", hora del negocio. */
  startTime: string;
}

/**
 * Horarios de una actividad. Se guardan como series (una por hora distinta);
 * duración y cupo salen de la actividad.
 */
export interface ActivityPlan {
  /** Vacío termina todas las series. */
  slots: ActivitySlot[];
  intervalWeeks: IntervalWeeks;
  /** "YYYY-MM-DD"; null = sin fecha de fin. */
  endsOn: string | null;
  tutorId: string | null;
}

export interface ActivityPlanResult {
  /** Series activas de la actividad después de guardar. */
  schedules: ScheduleDto[];
  /** Sesiones futuras que cambiaron, se crearon o se quitaron. */
  affectedSessions: number;
  /** Reservas canceladas (con crédito) porque su sesión dejó de existir. */
  cancelledBookings: number;
}

export interface ActivityOverview {
  activity: ActivityDto;
  /** Series activas, con el nombre del responsable. */
  schedules: (ScheduleDto & { tutorName: string | null })[];
  /** Personas con alguna reserva confirmada en las próximas sesiones. */
  people: { id: string; name: string }[];
}
