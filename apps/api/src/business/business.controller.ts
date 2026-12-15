import { Body, Controller, Get, Patch } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { BusinessDto } from '@agendamos/shared';
import type { Model } from 'mongoose';
import { z } from 'zod';
import type { AuthContext } from '../auth/auth.types.js';
import { Auth, Roles } from '../auth/decorators.js';
import { toBusinessDto } from '../common/dto.js';
import { AppError, notFound } from '../common/errors.js';
import { isDuplicateKey } from '../common/mongo-errors.js';
import { zTimezone, ZodPipe } from '../common/zod.pipe.js';
import { type Business, M } from '../database/models.js';
import {
  ApiErrors,
  ApiZodBody,
  ApiZodResponse,
  named,
} from '../docs/registry.js';
import { BusinessSchema } from '../docs/responses.js';

const hours = z
  .number()
  .int()
  .min(0)
  .max(24 * 30);

const patchSchema = named(
  z
    .object({
      name: z.string().trim().min(2).max(120),
      slug: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Solo minúsculas, números y guiones')
        .min(3)
        .max(60),
      timezone: zTimezone,
      vocabulary: z
        .object({
          activity: z.string().trim().min(1).max(40),
          tutor: z.string().trim().min(1).max(40),
          student: z.string().trim().min(1).max(40),
          session: z.string().trim().min(1).max(40),
        })
        .partial()
        .strict(),
      rules: z
        .object({
          cancelHoursBefore: hours,
          recoveryDays: z.number().int().min(0).max(365),
          weeksAhead: z.number().int().min(1).max(26),
          bookingCloseHoursBefore: hours,
        })
        .partial()
        .strict(),
      contact: z
        .object({
          email: z.email().trim().toLowerCase().or(z.literal('')),
          phone: z.string().trim().max(30),
          address: z.string().trim().max(200),
        })
        .partial()
        .strict(),
      currency: z.string().regex(/^[A-Z]{3}$/),
    })
    .partial()
    .strict(),
  'BusinessPatch',
  'Cambio parcial: solo se modifican los campos enviados, también dentro de rules, vocabulary y contact.',
);
type PatchBody = z.infer<typeof patchSchema>;

@ApiTags('Negocio')
@ApiBearerAuth()
@ApiErrors(401, 403)
@Controller('business')
@Roles('owner')
export class BusinessController {
  constructor(
    @InjectModel(M.Business) private readonly businesses: Model<Business>,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Datos del negocio (dueño/a)' })
  @ApiZodResponse(200, BusinessSchema)
  async get(@Auth() ctx: AuthContext): Promise<BusinessDto> {
    const business = await this.businesses.findById(ctx.businessId).lean();
    if (!business) throw notFound('Negocio');
    return toBusinessDto(business);
  }

  /**
   * Cambio parcial: los objetos anidados se actualizan campo por campo.
   * Cambiar `timezone` no mueve sesiones ya creadas (están en UTC).
   */
  @Patch()
  @ApiOperation({
    summary: 'Modificar el negocio (dueño/a)',
    description:
      'Cambiar `timezone` no mueve sesiones ya creadas: están guardadas en UTC.',
  })
  @ApiZodBody(patchSchema)
  @ApiZodResponse(200, BusinessSchema)
  @ApiErrors(400, 409)
  async patch(
    @Auth() ctx: AuthContext,
    @Body(new ZodPipe(patchSchema)) body: PatchBody,
  ): Promise<BusinessDto> {
    try {
      const business = await this.businesses
        .findByIdAndUpdate(
          ctx.businessId,
          { $set: toDotNotation(body) },
          {
            returnDocument: 'after',
            runValidators: true,
          },
        )
        .lean();
      if (!business) throw notFound('Negocio');
      return toBusinessDto(business);
    } catch (err) {
      if (isDuplicateKey(err, 'slug')) {
        throw new AppError('SLUG_TAKEN', 'Ese link ya lo usa otro negocio');
      }
      throw err;
    }
  }
}

/** { rules: { recoveryDays: 15 } } → { 'rules.recoveryDays': 15 } */
export function toDotNotation(
  obj: Record<string, unknown>,
  prefix = '',
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(out, toDotNotation(value as Record<string, unknown>, path));
    } else {
      out[path] = value;
    }
  }
  return out;
}
