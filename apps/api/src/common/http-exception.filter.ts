import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { Error as MongooseError } from 'mongoose';
import type { ApiError } from '@agendamos/shared';

const CODE_BY_STATUS: Record<number, string> = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  413: 'FILE_TOO_LARGE',
  429: 'RATE_LIMITED',
};

/** Lleva toda respuesta de error al formato único de docs/api.md. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpError');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (isApiError(body)) {
        res.status(status).json(body);
        return;
      }
      const message =
        typeof body === 'string'
          ? body
          : ((body as { message?: unknown }).message ?? exception.message);
      res.status(status).json({
        error: {
          code: CODE_BY_STATUS[status] ?? 'INTERNAL',
          message:
            status === 413
              ? 'El archivo es demasiado grande (máximo 10 MB)'
              : typeof message === 'string'
                ? message
                : Array.isArray(message)
                  ? message.join(', ')
                  : exception.message,
        },
      } satisfies ApiError);
      return;
    }

    // Validación del esquema de Mongoose (runValidators): dato inválido, no error interno.
    if (exception instanceof MongooseError.ValidationError) {
      res.status(HttpStatus.BAD_REQUEST).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Datos inválidos',
          details: {
            fields: Object.values(exception.errors).map((e) => ({
              path: e.path,
              message: e.message,
            })),
          },
        },
      } satisfies ApiError);
      return;
    }

    this.logger.error(exception);
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: { code: 'INTERNAL', message: 'Error interno' },
    } satisfies ApiError);
  }
}

function isApiError(body: unknown): body is ApiError {
  return (
    typeof body === 'object' &&
    body !== null &&
    'error' in body &&
    typeof (body as ApiError).error?.code === 'string'
  );
}
