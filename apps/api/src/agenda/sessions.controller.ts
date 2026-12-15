import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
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
  SessionCancelled,
  SessionDto,
  SessionInput,
  SessionPatch,
} from '@agendamos/shared';
import type { Model, Types } from 'mongoose';
import { z } from 'zod';
import type { AuthContext } from '../auth/auth.types.js';
import { Auth, Roles } from '../auth/decorators.js';
import { AppError, notFound } from '../common/errors.js';
import { zIdParam, zObjectId, ZodPipe } from '../common/zod.pipe.js';
import {
  type Activity,
  type Booking,
  type ClassSession,
  M,
  type User,
} from '../database/models.js';
import {
  ApiErrors,
  ApiIdParam,
  ApiZodBody,
  ApiZodResponse,
  named,
} from '../docs/registry.js';
import {
  SessionCancelledSchema,
  SessionListSchema,
  SessionSchema,
} from '../docs/responses.js';
import { toSessionDto } from './agenda.dto.js';
import { AgendaRefs } from './agenda.refs.js';
import { fieldError, zCapacity, zDuration, zTutorId } from './agenda.zod.js';
import { SessionOps } from './session-ops.js';

const MAX_RANGE_MS = 62 * 24 * 60 * 60 * 1000;

const listQuery = z
  .object({
    from: z.iso.datetime({ offset: true }),
    to: z.iso.datetime({ offset: true }),
    activityId: zObjectId.optional(),
    tutorId: zObjectId.optional(),
  })
  .refine(
    (q) => {
      const ms = Date.parse(q.to) - Date.parse(q.from);
      return ms > 0 && ms <= MAX_RANGE_MS;
    },
    { path: ['to'], message: 'El rango tiene que ser de hasta 62 días' },
  );

const createSchema = named(
  z
    .object({
      activityId: zObjectId,
      tutorId: zTutorId,
      startAt: z.iso
        .datetime({ offset: true })
        .meta({ example: '2027-03-06T13:00:00.000Z' }),
      durationMin: zDuration.optional().describe('Default: el de la actividad'),
      capacity: zCapacity.optional().describe('Default: el de la actividad'),
      published: z.boolean().optional().describe('Default true'),
      note: z.string().trim().max(500).optional(),
    })
    .strict() satisfies z.ZodType<SessionInput>,
  'SessionInput',
  'Sesión suelta (sin serie).',
);

const patchSchema = named(
  z
    .object({
      tutorId: zTutorId,
      startAt: z.iso.datetime({ offset: true }),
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
    ) satisfies z.ZodType<SessionPatch>,
  'SessionPatch',
);

@ApiTags('Sesiones')
@ApiBearerAuth()
@ApiErrors(401, 403)
@Controller('sessions')
export class SessionsController {
  constructor(
    @InjectModel(M.Session) private readonly sessions: Model<ClassSession>,
    @InjectModel(M.Activity) private readonly activities: Model<Activity>,
    @InjectModel(M.User) private readonly users: Model<User>,
    @InjectModel(M.Booking) private readonly bookings: Model<Booking>,
    private readonly refs: AgendaRefs,
    private readonly ops: SessionOps,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Calendario: sesiones en un rango',
    description:
      'Rango de hasta 62 días, sin paginar. Un tutor recibe solo las suyas.',
  })
  @ApiQuery({ name: 'from', example: '2026-12-01T03:00:00.000Z' })
  @ApiQuery({ name: 'to', example: '2027-01-01T03:00:00.000Z' })
  @ApiQuery({ name: 'activityId', required: false })
  @ApiQuery({ name: 'tutorId', required: false })
  @ApiZodResponse(200, SessionListSchema)
  @ApiErrors(400)
  async list(
    @Auth() ctx: AuthContext,
    @Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>,
  ): Promise<{ items: SessionDto[] }> {
    const tutorId = ctx.role === 'tutor' ? ctx.userId : q.tutorId;
    const items = await this.sessions
      .find({
        businessId: ctx.businessId,
        startAt: { $gte: new Date(q.from), $lt: new Date(q.to) },
        ...(q.activityId ? { activityId: q.activityId } : {}),
        ...(tutorId ? { tutorId } : {}),
      })
      .sort({ startAt: 1 })
      .lean();
    return { items: await this.toDtos(ctx.businessId, items) };
  }

  @Post()
  @Roles('owner')
  @ApiOperation({ summary: 'Crear una sesión suelta' })
  @ApiZodBody(createSchema)
  @ApiZodResponse(201, SessionSchema)
  @ApiErrors(400)
  async create(
    @Auth() ctx: AuthContext,
    @Body(new ZodPipe(createSchema)) body: SessionInput,
  ): Promise<SessionDto> {
    const activity = await this.refs.activity(ctx.businessId, body.activityId);
    const tutor = await this.refs.tutor(ctx.businessId, body.tutorId);
    const startAt = new Date(body.startAt);
    if (startAt <= new Date()) {
      throw fieldError('startAt', 'La fecha y hora ya pasaron');
    }
    const durationMin = body.durationMin ?? activity.durationMin;
    const doc = await this.sessions.create({
      businessId: ctx.businessId,
      activityId: activity._id,
      ...(tutor ? { tutorId: tutor._id } : {}),
      startAt,
      endAt: new Date(startAt.getTime() + durationMin * 60_000),
      capacity: body.capacity ?? activity.defaultCapacity,
      published: body.published ?? true,
      ...(body.note ? { note: body.note } : {}),
    });
    const [dto] = await this.toDtos(ctx.businessId, [doc.toObject()]);
    return dto;
  }

  @Patch(':id')
  @Roles('owner')
  @ApiOperation({
    summary: 'Editar una sesión',
    description:
      'Queda marcada como editada a mano: los cambios de su serie ya no la pisan (salvo si solo cambia `published`). `CAPACITY_BELOW_BOOKED` si el cupo nuevo es menor que los lugares ocupados.',
  })
  @ApiIdParam()
  @ApiZodBody(patchSchema)
  @ApiZodResponse(200, SessionSchema)
  @ApiErrors(400, 404, 409)
  async update(
    @Auth() ctx: AuthContext,
    @Param(new ZodPipe(zIdParam)) params: { id: string },
    @Body(new ZodPipe(patchSchema)) body: SessionPatch,
  ): Promise<SessionDto> {
    const current = await this.sessions
      .findOne({ _id: params.id, businessId: ctx.businessId })
      .lean();
    if (!current) throw notFound('Sesión');
    if (current.status === 'cancelled') {
      throw new AppError('INVALID_STATE', 'La sesión está cancelada');
    }

    const now = new Date();
    const $set: Record<string, unknown> = {};
    const $unset: Record<string, 1> = {};

    if (body.startAt !== undefined || body.durationMin !== undefined) {
      if (current.startAt <= now) {
        throw new AppError(
          'INVALID_STATE',
          'La sesión ya empezó: no se puede cambiar el horario',
        );
      }
      const startAt = body.startAt ? new Date(body.startAt) : current.startAt;
      if (startAt <= now) {
        throw fieldError('startAt', 'La fecha y hora ya pasaron');
      }
      const minutes =
        body.durationMin ??
        (current.endAt.getTime() - current.startAt.getTime()) / 60_000;
      $set.startAt = startAt;
      $set.endAt = new Date(startAt.getTime() + minutes * 60_000);
    }
    if (body.tutorId === null) {
      $unset.tutorId = 1;
    } else if (body.tutorId !== undefined) {
      const tutor = await this.refs.tutor(ctx.businessId, body.tutorId);
      $set.tutorId = tutor!._id;
    }
    if (body.note !== undefined) {
      if (body.note) $set.note = body.note;
      else $unset.note = 1;
    }
    if (body.capacity !== undefined) $set.capacity = body.capacity;
    if (body.published !== undefined) $set.published = body.published;
    const onlyPublished = Object.keys(body).every((k) => k === 'published');
    if (!onlyPublished) $set.isException = true;

    const doc = await this.sessions
      .findOneAndUpdate(
        {
          _id: current._id,
          businessId: ctx.businessId,
          status: 'scheduled',
          // Condición atómica: una reserva simultánea no la deja excedida.
          ...(body.capacity !== undefined
            ? { bookedCount: { $lte: body.capacity } }
            : {}),
        },
        { $set, ...(Object.keys($unset).length ? { $unset } : {}) },
        { returnDocument: 'after', runValidators: true },
      )
      .lean();
    if (!doc) {
      throw body.capacity !== undefined
        ? new AppError(
            'CAPACITY_BELOW_BOOKED',
            'El cupo no puede ser menor que los lugares ya ocupados',
          )
        : new AppError('INVALID_STATE', 'La sesión cambió; recargá');
    }
    if ($set.startAt) {
      await this.bookings.updateMany(
        { businessId: ctx.businessId, sessionId: doc._id },
        { $set: { sessionStartAt: doc.startAt } },
      );
    }
    const [dto] = await this.toDtos(ctx.businessId, [doc]);
    return dto;
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Roles('owner')
  @ApiOperation({
    summary: 'Cancelar una sesión',
    description:
      'Cancela la sesión y sus reservas confirmadas, con crédito de recuperación. Los avisos por email llegan en la fase 5.',
  })
  @ApiIdParam()
  @ApiZodResponse(200, SessionCancelledSchema)
  @ApiErrors(404, 409)
  async cancel(
    @Auth() ctx: AuthContext,
    @Param(new ZodPipe(zIdParam)) params: { id: string },
  ): Promise<SessionCancelled> {
    const current = await this.sessions
      .findOne({ _id: params.id, businessId: ctx.businessId })
      .lean();
    if (!current) throw notFound('Sesión');
    if (current.status === 'cancelled') {
      throw new AppError('INVALID_STATE', 'La sesión ya estaba cancelada');
    }
    if (current.endAt <= new Date()) {
      throw new AppError('INVALID_STATE', 'La sesión ya terminó');
    }
    const business = await this.refs.business(ctx.businessId);
    const res = await this.ops.cancel(
      ctx.businessId,
      [current._id],
      business.rules.recoveryDays,
    );
    const doc = await this.sessions
      .findOne({ _id: current._id, businessId: ctx.businessId })
      .lean();
    const [session] = await this.toDtos(ctx.businessId, [doc!]);
    return { session, cancelledBookings: res.cancelledBookings };
  }

  /** Resuelve nombres de actividad y responsable con dos consultas. */
  private async toDtos(
    businessId: Types.ObjectId,
    items: ClassSession[],
  ): Promise<SessionDto[]> {
    const activityIds = [...new Set(items.map((s) => s.activityId.toString()))];
    const tutorIds = [
      ...new Set(
        items.flatMap((s) => (s.tutorId ? [s.tutorId.toString()] : [])),
      ),
    ];
    const [activities, tutors] = await Promise.all([
      this.activities
        .find({ businessId, _id: { $in: activityIds } })
        .select('name color')
        .lean(),
      tutorIds.length
        ? this.users
            .find({ businessId, _id: { $in: tutorIds } })
            .select('name')
            .lean()
        : [],
    ]);
    const aMap = new Map(activities.map((a) => [a._id.toString(), a]));
    const tMap = new Map(tutors.map((u) => [u._id.toString(), u]));
    return items.map((s) => toSessionDto(s, aMap, tMap));
  }
}
