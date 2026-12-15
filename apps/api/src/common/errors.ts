import { HttpException, HttpStatus } from '@nestjs/common';

/** Códigos de error de docs/api.md, con su estado HTTP. */
export const ERROR_STATUS = {
  VALIDATION_ERROR: HttpStatus.BAD_REQUEST,
  UNAUTHENTICATED: HttpStatus.UNAUTHORIZED,
  INVALID_CREDENTIALS: HttpStatus.UNAUTHORIZED,
  FORBIDDEN: HttpStatus.FORBIDDEN,
  NOT_FOUND: HttpStatus.NOT_FOUND,
  INVALID_TOKEN: HttpStatus.NOT_FOUND,
  EMAIL_TAKEN: HttpStatus.CONFLICT,
  SLUG_TAKEN: HttpStatus.CONFLICT,
  LAST_OWNER: HttpStatus.CONFLICT,
  INVALID_STATE: HttpStatus.CONFLICT,
  SESSION_FULL: HttpStatus.CONFLICT,
  BOOKING_CLOSED: HttpStatus.CONFLICT,
  ALREADY_BOOKED: HttpStatus.CONFLICT,
  RECOVERY_NOT_AVAILABLE: HttpStatus.CONFLICT,
  RECOVERY_SESSION_INVALID: HttpStatus.CONFLICT,
  CAPACITY_BELOW_BOOKED: HttpStatus.CONFLICT,
  FILE_TOO_LARGE: HttpStatus.PAYLOAD_TOO_LARGE,
  RATE_LIMITED: HttpStatus.TOO_MANY_REQUESTS,
  INTERNAL: HttpStatus.INTERNAL_SERVER_ERROR,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

/** Error de negocio: se serializa como `{ error: { code, message, details } }`. */
export class AppError extends HttpException {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(
      { error: { code, message, ...(details ? { details } : {}) } },
      ERROR_STATUS[code],
    );
  }
}

export const notFound = (what = 'Recurso') =>
  new AppError('NOT_FOUND', `${what} no encontrado`);
