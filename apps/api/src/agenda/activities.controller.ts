import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type {
  ActivityDto,
  ActivityInput,
  ActivityOverview,
  ActivityPlan,
  ActivityPlanResult,
} from '@agendamos/shared';
import type { Model } from 'mongoose';
import { z } from 'zod';
import type { AuthContext } from '../auth/auth.types.js';
import { Auth, Roles } from '../auth/decorators.js';
import { AppError, notFound } from '../common/errors.js';
import { zIdParam, zObjectId, ZodPipe } from '../common/zod.pipe.js';
import { type Activity, M } from '../database/models.js';
import {
  ApiErrors,
  ApiIdParam,
  ApiZodBody,
  ApiZodResponse,
  named,
} from '../docs/registry.js';
import {
  ActivityListSchema,
  ActivityOverviewListSchema,
  ActivityPlanResultSchema,
  ActivitySchema,
} from '../docs/responses.js';
import { toActivityDto } from './agenda.dto.js';
import { AgendaRefs } from './agenda.refs.js';
import {
  zCapacity,
  zDuration,
  zInterval,
  zLocalDate,
  zTime,
} from './agenda.zod.js';
import { ActivityPlans } from './activity-plans.js';

const fields = {
  name: z.string().trim().min(2).max(120).meta({ example: 'Torno inicial' }),
  description: z.string().trim().max(2000),
  durationMin: zDuration.meta({ example: 120 }),
  defaultCapacity: zCapacity.meta({ example: 6 }),
  price: z.number().int().min(0).describe('Centavos'),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, 'Color inválido (#RRGGBB)'),
};

const createSchema = named(
  z
    .object({
      ...fields,
      description: fields.description.optional(),
      price: fields.price.optional(),
      color: fields.color.optional(),
    })
    .strict() satisfies z.ZodType<ActivityInput>,
  'ActivityInput',
);

const patchSchema = named(
  z
    .object({ ...fields, active: z.boolean() })
    .partial()
    .strict(),
  'ActivityPatch',
  'Cambiar duración o cupo no toca las sesiones ya creadas (los horarios sí, al guardarlos). Archivar (`active: false`) termina sus series.',
);

const planSchema = named(
  z
    .object({
      slots: z
        .array(
          z
            .object({
              weekday: z.number().int().min(0).max(6).describe('0 = domingo'),
              startTime: zTime,
            })
            .strict(),
        )
        .max(21)
        .refine(
          (v) =>
            new Set(v.map((s) => `${s.weekday} ${s.startTime}`)).size ===
            v.length,
          'Hay horarios repetidos',
        )
        .meta({
          example: [
            { weekday: 1, startTime: '10:00' },
            { weekday: 3, startTime: '10:00' },
          ],
        }),
      intervalWeeks: zInterval,
      endsOn: zLocalDate.nullable(),
      tutorId: zObjectId.nullable().describe('Responsable (users) o null'),
    })
    .strict() satisfies z.ZodType<ActivityPlan>,
  'ActivityPlan',
  'Horarios de la actividad. Se guardan como series (una por hora distinta).',
);

const listQuery = z.object({
  active: z.enum(['true', 'false']).optional(),
});

@ApiTags('Actividades')
@ApiBearerAuth()
@ApiErrors(401, 403)
@Controller('activities')
export class ActivitiesController {
  constructor(
    @InjectModel(M.Activity) private readonly activities: Model<Activity>,
    private readonly refs: AgendaRefs,
    private readonly plans: ActivityPlans,
  ) {}

  @Get('overview')
  @Roles('owner')
  @ApiOperation({
    summary: 'Actividades con sus horarios y personas',
    description:
      'Cada actividad con sus series activas y las personas con alguna reserva confirmada en sus próximas sesiones.',
  })
  @ApiQuery({ name: 'active', required: false, enum: ['true', 'false'] })
  @ApiZodResponse(200, ActivityOverviewListSchema)
  async overview(
    @Auth() ctx: AuthContext,
    @Query(new ZodPipe(listQuery)) query: z.infer<typeof listQuery>,
  ): Promise<{ items: ActivityOverview[] }> {
    return {
      items: await this.plans.overview(
        ctx.businessId,
        query.active !== 'false',
      ),
    };
  }

  @Put(':id/plan')
  @Roles('owner')
  @ApiOperation({
    summary: 'Guardar los horarios de una actividad',
    description:
      'Deja una serie activa por cada hora distinta. Las series que coinciden por hora se editan (días, frecuencia, fin, responsable, y duración y cupo de la actividad); las que sobran se terminan y las horas nuevas crean una serie desde hoy. Las sesiones que dejan de corresponder se borran si nunca tuvieron reservas y si no se cancelan con crédito. Las sesiones editadas a mano no se tocan.',
  })
  @ApiIdParam()
  @ApiZodBody(planSchema)
  @ApiZodResponse(200, ActivityPlanResultSchema)
  @ApiErrors(400, 404, 409)
  async savePlan(
    @Auth() ctx: AuthContext,
    @Param(new ZodPipe(zIdParam)) params: { id: string },
    @Body(new ZodPipe(planSchema)) body: ActivityPlan,
  ): Promise<ActivityPlanResult> {
    const activity = await this.activities
      .findOne({ _id: params.id, businessId: ctx.businessId })
      .lean();
    if (!activity) throw notFound('Actividad');
    if (!activity.active) {
      throw new AppError('INVALID_STATE', 'La actividad está archivada');
    }
    const business = await this.refs.business(ctx.businessId);
    const tutor = await this.refs.tutor(ctx.businessId, body.tutorId);
    return this.plans.save(business, activity, body, tutor);
  }

  @Get()
  @ApiOperation({ summary: 'Listar actividades del negocio' })
  @ApiQuery({ name: 'active', required: false, enum: ['true', 'false'] })
  @ApiZodResponse(200, ActivityListSchema)
  async list(
    @Auth() ctx: AuthContext,
    @Query(new ZodPipe(listQuery)) query: z.infer<typeof listQuery>,
  ): Promise<{ items: ActivityDto[] }> {
    const items = await this.activities
      .find({
        businessId: ctx.businessId,
        ...(query.active ? { active: query.active === 'true' } : {}),
      })
      .sort({ name: 1 })
      .collation({ locale: 'es' })
      .lean();
    return { items: items.map(toActivityDto) };
  }

  @Post()
  @Roles('owner')
  @ApiOperation({ summary: 'Crear una actividad' })
  @ApiZodBody(createSchema)
  @ApiZodResponse(201, ActivitySchema)
  @ApiErrors(400)
  async create(
    @Auth() ctx: AuthContext,
    @Body(new ZodPipe(createSchema)) body: ActivityInput,
  ): Promise<ActivityDto> {
    const doc = await this.activities.create({
      ...body,
      businessId: ctx.businessId,
    });
    return toActivityDto(doc.toObject());
  }

  @Patch(':id')
  @Roles('owner')
  @ApiOperation({ summary: 'Modificar o archivar una actividad' })
  @ApiIdParam()
  @ApiZodBody(patchSchema)
  @ApiZodResponse(200, ActivitySchema)
  @ApiErrors(400, 404)
  async update(
    @Auth() ctx: AuthContext,
    @Param(new ZodPipe(zIdParam)) params: { id: string },
    @Body(new ZodPipe(patchSchema)) body: z.infer<typeof patchSchema>,
  ): Promise<ActivityDto> {
    const doc = await this.activities
      .findOneAndUpdate(
        { _id: params.id, businessId: ctx.businessId },
        { $set: body },
        { returnDocument: 'after', runValidators: true },
      )
      .lean();
    if (!doc) throw notFound('Actividad');
    if (body.active === false) {
      await this.plans.endAll(await this.refs.business(ctx.businessId), doc);
    }
    return toActivityDto(doc);
  }
}
