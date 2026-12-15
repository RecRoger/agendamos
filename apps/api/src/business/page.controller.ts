import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type BusinessPageDto,
  type BusinessPageInput,
  IMAGE_KINDS,
  type PageImage,
} from '@agendamos/shared';
import type { Model } from 'mongoose';
import { z } from 'zod';
import { fieldError } from '../agenda/agenda.zod.js';
import type { AuthContext } from '../auth/auth.types.js';
import { Auth, Roles } from '../auth/decorators.js';
import { notFound } from '../common/errors.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { type Business, M } from '../database/models.js';
import {
  ApiErrors,
  ApiZodBody,
  ApiZodResponse,
  named,
} from '../docs/registry.js';
import { BusinessPageSchema, PageImageSchema } from '../docs/responses.js';
import { BusinessPages } from './business-pages.js';
import { MAX_UPLOAD_BYTES, PageImages } from './page-images.js';
import { pageSchema } from './page.zod.js';

const pageInput = named(
  pageSchema satisfies z.ZodType<BusinessPageInput, unknown>,
  'BusinessPageInput',
  'Reemplaza toda la página. Texto vacío o `null` = no se muestra. Guardar publica.',
);

const uploadSchema = z.object({ kind: z.enum(IMAGE_KINDS) });

@ApiTags('Negocio')
@ApiBearerAuth()
@ApiErrors(401, 403)
@Controller('business')
@Roles('owner')
export class PageController {
  constructor(
    @InjectModel(M.Business) private readonly businesses: Model<Business>,
    private readonly pages: BusinessPages,
    private readonly images: PageImages,
  ) {}

  @Get('page')
  @ApiOperation({ summary: 'Página pública del negocio, para editarla' })
  @ApiZodResponse(200, BusinessPageSchema)
  get(@Auth() ctx: AuthContext): Promise<BusinessPageDto> {
    return this.pages.get(ctx.businessId);
  }

  @Put('page')
  @ApiOperation({
    summary: 'Guardar y publicar la página',
    description:
      'Las fotos se suben antes con POST /business/images. Al guardar se borran las que dejaron de usarse y las subidas hace más de 24 h sin usar. Instagram acepta "@usuario"; WhatsApp, un número.',
  })
  @ApiZodBody(pageInput)
  @ApiZodResponse(200, BusinessPageSchema)
  @ApiErrors(400)
  save(
    @Auth() ctx: AuthContext,
    @Body(new ZodPipe(pageInput)) body: BusinessPageInput,
  ): Promise<BusinessPageDto> {
    return this.pages.save(ctx.businessId, body);
  }

  @Post('images')
  @HttpCode(201)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    }),
  )
  @ApiOperation({
    summary: 'Subir una foto de la página',
    description:
      'JPEG, PNG, WebP o AVIF de hasta 10 MB. Se gira, se achica según `kind`, se convierte a WebP y se le quitan los metadatos. Queda sin usar hasta guardar la página.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'kind'],
      properties: {
        file: { type: 'string', format: 'binary' },
        kind: { type: 'string', enum: [...IMAGE_KINDS] },
      },
    },
  })
  @ApiZodResponse(201, PageImageSchema, 'Creada')
  @ApiErrors(400, 413)
  async upload(
    @Auth() ctx: AuthContext,
    @Body(new ZodPipe(uploadSchema)) body: z.infer<typeof uploadSchema>,
    @UploadedFile() file: { buffer?: Buffer } | undefined,
  ): Promise<PageImage> {
    if (!file?.buffer?.length) throw fieldError('file', 'Elegí una foto');
    const business = await this.businesses
      .findById(ctx.businessId, { slug: 1 })
      .lean();
    if (!business) throw notFound('Negocio');
    const img = await this.images.upload(
      ctx.businessId,
      body.kind,
      file.buffer,
    );
    return this.images.toDto(business.slug, img);
  }
}
