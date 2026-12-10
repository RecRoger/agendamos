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

// ---- Taller y usuarios ----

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
  vocabulary: { activity: string; tutor: string; student: string; session: string };
  rules: {
    cancelHoursBefore: number;
    recoveryDays: number;
    weeksAhead: number;
    bookingCloseHoursBefore: number;
  };
  contact: { email?: string; phone?: string; address?: string };
  currency: string;
  plan: { code: string; trialEndsAt?: string };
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
