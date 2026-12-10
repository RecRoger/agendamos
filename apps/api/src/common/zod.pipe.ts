import { PipeTransform } from '@nestjs/common';
import { z } from 'zod';
import { AppError } from './errors.js';

/**
 * Valida y transforma body, query o params con un esquema Zod.
 * Uso: `@Body(new ZodPipe(schema)) body: z.infer<typeof schema>`.
 * Los campos desconocidos se rechazan (esquemas con `.strict()`).
 */
export class ZodPipe<T extends z.ZodType> implements PipeTransform {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new AppError('VALIDATION_ERROR', 'Datos inválidos', {
        fields: result.error.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      });
    }
    return result.data;
  }
}

/** Validadores reutilizables. */
export const zObjectId = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'Identificador inválido');

export const zEmail = z
  .email('Email inválido')
  .trim()
  .toLowerCase()
  .max(254);

export const zPassword = z
  .string()
  .min(10, 'La contraseña debe tener al menos 10 caracteres')
  .max(200);

export const zTimezone = z.string().refine(isValidTimezone, {
  message: 'Zona horaria inválida',
});

export const zIdParam = z.object({ id: zObjectId });

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
