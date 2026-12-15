import {
  Controller,
  Get,
  Param,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ApiOperation, ApiParam, ApiProduces, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { PublicActivity, PublicBusiness } from '@agendamos/shared';
import type { Response } from 'express';
import type { Model } from 'mongoose';
import { z } from 'zod';
import { todayIn } from '../agenda/recurrence.js';
import { Public } from '../auth/decorators.js';
import { notFound } from '../common/errors.js';
import { zObjectId, ZodPipe } from '../common/zod.pipe.js';
import {
  type Activity,
  type Business,
  M,
  type ScheduleRule,
  type User,
} from '../database/models.js';
import { BusinessPages } from '../business/business-pages.js';
import { PageImages } from '../business/page-images.js';
import { ApiErrors, ApiZodResponse } from '../docs/registry.js';
import {
  PublicActivityListSchema,
  PublicBusinessSchema,
} from '../docs/responses.js';

const zSlug = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  .max(60);
const slugParam = z.object({ slug: zSlug });
const imageParam = z.object({ slug: zSlug, id: zObjectId });

const ApiSlugParam = () =>
  ApiParam({ name: 'slug', description: 'Link del negocio: /t/{slug}' });

/** Lo que ve cualquiera desde el link del negocio, sin login. */
@ApiTags('Público')
@Controller('public/businesses')
@Public()
@UseGuards(ThrottlerGuard)
export class PublicController {
  constructor(
    @InjectModel(M.Business) private readonly businesses: Model<Business>,
    @InjectModel(M.User) private readonly users: Model<User>,
    @InjectModel(M.Activity) private readonly activities: Model<Activity>,
    @InjectModel(M.Schedule) private readonly schedules: Model<ScheduleRule>,
    private readonly pages: BusinessPages,
    private readonly images: PageImages,
  ) {}

  private async bySlug(slug: string): Promise<Business> {
    const b = await this.businesses.findOne({ slug }).lean();
    if (!b) throw notFound('Negocio');
    return b;
  }

  @Get(':slug')
  @ApiOperation({ summary: 'Página pública del negocio' })
  @ApiSlugParam()
  @ApiZodResponse(200, PublicBusinessSchema)
  @ApiErrors(404, 429)
  async business(
    @Param(new ZodPipe(slugParam)) { slug }: { slug: string },
  ): Promise<PublicBusiness> {
    const b = await this.bySlug(slug);
    const team = await this.users
      .find({ businessId: b._id, status: 'active' }, { name: 1 })
      .sort({ createdAt: 1 })
      .lean();
    return {
      name: b.name,
      slug: b.slug,
      timezone: b.timezone,
      currency: b.currency,
      vocabulary: b.vocabulary,
      contact: this.pages.contact(b),
      rules: {
        cancelHoursBefore: b.rules.cancelHoursBefore,
        recoveryDays: b.rules.recoveryDays,
      },
      page: await this.pages.view(b),
      team: team.map((u) => ({ name: u.name })),
    };
  }

  @Get(':slug/activities')
  @ApiOperation({
    summary: 'Actividades activas con sus horarios',
    description:
      '`schedules`: series activas, abiertas a reserva y que no terminaron.',
  })
  @ApiSlugParam()
  @ApiZodResponse(200, PublicActivityListSchema)
  @ApiErrors(404, 429)
  async activityList(
    @Param(new ZodPipe(slugParam)) { slug }: { slug: string },
  ): Promise<{ items: PublicActivity[] }> {
    const b = await this.bySlug(slug);
    const [acts, series] = await Promise.all([
      this.activities
        .find({ businessId: b._id, active: true })
        .sort({ name: 1 })
        .collation({ locale: 'es' })
        .lean(),
      this.schedules
        .find({
          businessId: b._id,
          active: true,
          published: true,
          $or: [
            { endsOn: { $exists: false } },
            { endsOn: { $gte: todayIn(b.timezone) } },
          ],
        })
        .sort({ startTime: 1 })
        .lean(),
    ]);
    return {
      items: acts.map((a) => ({
        id: a._id.toString(),
        name: a.name,
        ...(a.description ? { description: a.description } : {}),
        durationMin: a.durationMin,
        defaultCapacity: a.defaultCapacity,
        ...(a.price !== undefined ? { price: a.price } : {}),
        schedules: series
          .filter((s) => s.activityId.equals(a._id))
          .map((s) => ({
            weekdays: [...s.weekdays].sort((x, y) => x - y),
            startTime: s.startTime,
            durationMin: s.durationMin,
            intervalWeeks: s.intervalWeeks,
          })),
      })),
    };
  }

  @Get(':slug/images/:id')
  @ApiOperation({
    summary: 'Foto de la página (WebP)',
    description: 'Una foto nunca cambia: se cachea un año.',
  })
  @ApiSlugParam()
  @ApiParam({ name: 'id' })
  @ApiProduces('image/webp')
  @ApiErrors(404)
  async image(
    @Param(new ZodPipe(imageParam)) p: { slug: string; id: string },
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const b = await this.bySlug(p.slug);
    const file = await this.images.file(b._id, p.id);
    if (!file) throw notFound('Foto');
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    return new StreamableFile(file.data, {
      type: file.contentType,
      length: file.data.length,
    });
  }
}
