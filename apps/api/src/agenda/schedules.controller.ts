import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  ScheduleCreated,
  ScheduleDto,
  ScheduleEnd,
  ScheduleInput,
  SchedulePatch,
  ScheduleUpdated,
} from '@agendamos/shared';
import type { Model } from 'mongoose';
import { z } from 'zod';
import type { AuthContext } from '../auth/auth.types.js';
import { Auth, Roles } from '../auth/decorators.js';
import { AppError, notFound } from '../common/errors.js';
import { zIdParam, zObjectId, ZodPipe } from '../common/zod.pipe.js';
import { M, type ScheduleRule } from '../database/models.js';
import {
  ApiErrors,
  ApiIdParam,
  ApiZodBody,
  ApiZodResponse,
  named,
} from '../docs/registry.js';
import {
  ScheduleCreatedSchema,
  ScheduleSchema,
  ScheduleUpdatedSchema,
} from '../docs/responses.js';
import { toScheduleDto } from './agenda.dto.js';
import { AgendaRefs } from './agenda.refs.js';
import {
  fieldError,
  zCapacity,
  zDuration,
  zInterval,
  zLocalDate,
  zTime,
  zTutorId,
} from './agenda.zod.js';
import { nthOccurrenceDate, todayIn } from './recurrence.js';
import { ScheduleOps, type SeriesChange } from './schedule-ops.js';

const zWeekdays = z
  .array(z.number().int().min(0).max(6))
  .min(1)
  .max(7)
  .refine((v) => new Set(v).size === v.length, 'Días repetidos')
  .describe('0 = domingo');

const createSchema = named(
  z
    .object({
      activityId: zObjectId,
      tutorId: zTutorId,
      weekdays: zWeekdays.meta({ example: [1, 3] }),
      intervalWeeks: zInterval.optional().describe('Default 1'),
      startTime: zTime.meta({ example: '18:30' }),
      startsOn: zLocalDate.meta({ example: '2027-03-01' }),
      endsOn: zLocalDate.optional(),
      occurrences: z
        .number()
        .int()
        .min(2)
        .max(52)
        .optional()
        .describe('"Después de N sesiones". Excluyente con endsOn'),
      durationMin: zDuration.optional().describe('Default: el de la actividad'),
      capacity: zCapacity.optional().describe('Default: el de la actividad'),
      published: z.boolean().optional().describe('Default true'),
      note: z
        .string()
        .trim()
        .max(500)
        .optional()
        .describe('Se copia a cada sesión'),
    })
    .strict()
    .refine((b) => !(b.endsOn && b.occurrences), {
      path: ['occurrences'],
      message: 'Elegí fecha de fin o cantidad de sesiones, no las dos',
    })
    .refine((b) => !b.endsOn || b.endsOn >= b.startsOn, {
      path: ['endsOn'],
      message: 'La fecha de fin es anterior al inicio',
    }) satisfies z.ZodType<ScheduleInput>,
  'ScheduleInput',
  'Serie de sesiones. Genera las sesiones hasta `weeksAhead` en el mismo pedido.',
);

const patchSchema = named(
  z
    .object({
      tutorId: zTutorId,
      weekdays: zWeekdays,
      intervalWeeks: zInterval,
      startTime: zTime,
      durationMin: zDuration,
      capacity: zCapacity,
      published: z.boolean(),
      note: z.string().trim().max(500).describe('Vacío borra la nota'),
    })
    .partial()
    .strict()
    .refine(
      (b) => Object.keys(b).length > 0,
      'No hay cambios',
    ) satisfies z.ZodType<SchedulePatch>,
  'SchedulePatch',
);

const endSchema = named(
  z.object({ endsOn: zLocalDate }).strict() satisfies z.ZodType<ScheduleEnd>,
  'ScheduleEnd',
);

@ApiTags('Series')
@ApiBearerAuth()
@ApiErrors(401, 403)
@Controller('schedules')
@Roles('owner')
export class SchedulesController {
  constructor(
    @InjectModel(M.Schedule) private readonly schedules: Model<ScheduleRule>,
    private readonly refs: AgendaRefs,
    private readonly series: ScheduleOps,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Crear una serie que se repite' })
  @ApiZodBody(createSchema)
  @ApiZodResponse(201, ScheduleCreatedSchema)
  @ApiErrors(400)
  async create(
    @Auth() ctx: AuthContext,
    @Body(new ZodPipe(createSchema)) body: ScheduleInput,
  ): Promise<ScheduleCreated> {
    const business = await this.refs.business(ctx.businessId);
    const activity = await this.refs.activity(ctx.businessId, body.activityId);
    const tutor = await this.refs.tutor(ctx.businessId, body.tutorId);
    const zone = business.timezone;
    if (body.startsOn < todayIn(zone)) {
      throw fieldError('startsOn', 'La fecha de inicio ya pasó');
    }

    const rule = {
      weekdays: body.weekdays,
      intervalWeeks: body.intervalWeeks ?? 1,
      startTime: body.startTime,
      startsOn: body.startsOn,
    };
    const endsOn = body.occurrences
      ? nthOccurrenceDate(rule, zone, body.occurrences)
      : body.endsOn;
    const res = await this.series.create(business, {
      ...rule,
      activity,
      ...(tutor ? { tutor } : {}),
      ...(endsOn ? { endsOn } : {}),
      durationMin: body.durationMin,
      capacity: body.capacity,
      published: body.published,
      note: body.note,
    });
    return {
      schedule: toScheduleDto(res.schedule),
      sessionsCreated: res.sessionsCreated,
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Ver una serie' })
  @ApiIdParam()
  @ApiZodResponse(200, ScheduleSchema)
  @ApiErrors(404)
  async get(
    @Auth() ctx: AuthContext,
    @Param(new ZodPipe(zIdParam)) params: { id: string },
  ): Promise<ScheduleDto> {
    const schedule = await this.schedules
      .findOne({ _id: params.id, businessId: ctx.businessId })
      .lean();
    if (!schedule) throw notFound('Serie');
    return toScheduleDto(schedule);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Editar una serie',
    description:
      'Se aplica a las sesiones futuras que no se editaron a mano (`published` se aplica a todas). Si cambian los días o la frecuencia, las fechas que ya no corresponden se quitan: se borran si nunca tuvieron reservas y si no se cancelan con crédito. `CAPACITY_BELOW_BOOKED` si el cupo nuevo es menor que los lugares ocupados.',
  })
  @ApiIdParam()
  @ApiZodBody(patchSchema)
  @ApiZodResponse(200, ScheduleUpdatedSchema)
  @ApiErrors(400, 404, 409)
  async update(
    @Auth() ctx: AuthContext,
    @Param(new ZodPipe(zIdParam)) params: { id: string },
    @Body(new ZodPipe(patchSchema)) body: SchedulePatch,
  ): Promise<ScheduleUpdated> {
    const current = await this.findActive(ctx, params.id);
    const business = await this.refs.business(ctx.businessId);
    const { tutorId, ...rest } = body;
    const tutor =
      tutorId === undefined
        ? undefined
        : ((await this.refs.tutor(ctx.businessId, tutorId)) ?? null);
    return dto(await this.series.update(business, current, rest, tutor));
  }

  @Post(':id/end')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Terminar (o extender) una serie',
    description:
      'Fija la última fecha. Las sesiones posteriores se quitan: se borran si nunca tuvieron reservas y si no se cancelan con crédito. Una fecha posterior a la actual extiende la serie.',
  })
  @ApiIdParam()
  @ApiZodBody(endSchema)
  @ApiZodResponse(200, ScheduleUpdatedSchema)
  @ApiErrors(400, 404, 409)
  async end(
    @Auth() ctx: AuthContext,
    @Param(new ZodPipe(zIdParam)) params: { id: string },
    @Body(new ZodPipe(endSchema)) body: ScheduleEnd,
  ): Promise<ScheduleUpdated> {
    const current = await this.findActive(ctx, params.id);
    const business = await this.refs.business(ctx.businessId);
    const today = todayIn(business.timezone);
    if (body.endsOn < today && body.endsOn < current.startsOn) {
      throw fieldError('endsOn', 'Elegí una fecha desde hoy');
    }
    return dto(await this.series.end(business, current, body.endsOn));
  }

  private async findActive(ctx: AuthContext, id: string) {
    const schedule = await this.schedules
      .findOne({ _id: id, businessId: ctx.businessId })
      .lean();
    if (!schedule) throw notFound('Serie');
    if (!schedule.active) {
      throw new AppError('INVALID_STATE', 'La serie ya terminó');
    }
    return schedule;
  }
}

function dto(c: SeriesChange): ScheduleUpdated {
  return {
    schedule: toScheduleDto(c.schedule),
    affectedSessions: c.affectedSessions,
    cancelledBookings: c.cancelledBookings,
  };
}
