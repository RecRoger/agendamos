// Valores definidos en docs/modelo-datos.md.

export const USER_ROLES = ['owner', 'tutor'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const BOOKING_STATUSES = ['confirmed', 'cancelled'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_STATUSES = [
  'pending',
  'partial',
  'paid',
  'waived',
  'refunded',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const ATTENDANCE_VALUES = ['present', 'absent'] as const;
export type Attendance = (typeof ATTENDANCE_VALUES)[number] | null;
