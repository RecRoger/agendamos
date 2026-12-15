import { z } from 'zod';
import { AppError } from '../common/errors.js';
import { zObjectId } from '../common/zod.pipe.js';
import { HH_MM, YYYY_MM_DD } from '../database/schemas/common.js';

export const zLocalDate = z
  .string()
  .regex(YYYY_MM_DD, 'Fecha inválida (AAAA-MM-DD)');
export const zTime = z.string().regex(HH_MM, 'Hora inválida (HH:mm)');
export const zDuration = z
  .number()
  .int()
  .min(5)
  .max(24 * 60);
export const zCapacity = z.number().int().min(1).max(1000);
export const zTutorId = zObjectId
  .nullable()
  .optional()
  .describe('Responsable (users). `null` o ausente = sin responsable');

/** Error de validación de un campo, con el mismo formato que el ZodPipe. */
export function fieldError(path: string, message: string): AppError {
  return new AppError('VALIDATION_ERROR', 'Datos inválidos', {
    fields: [{ path, message }],
  });
}

export const zInterval = z
  .union([z.literal(1), z.literal(2), z.literal(4)])
  .describe('Cada cuántas semanas');
