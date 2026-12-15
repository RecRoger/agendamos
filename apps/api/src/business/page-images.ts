import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ImageKind, PageImage } from '@agendamos/shared';
import type { Model, Types } from 'mongoose';
import sharp, { type OutputInfo, type ResizeOptions } from 'sharp';
import { fieldError } from '../agenda/agenda.zod.js';
import { type Image, M } from '../database/models.js';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Formatos de entrada que sharp lee sin librerías extra (avif sale como heif). */
const INPUT_FORMATS = new Set(['jpeg', 'png', 'webp', 'heif']);

/** Tamaño máximo por tipo de foto (docs/modelo-datos.md). Nunca se agranda. */
const SIZES: Record<ImageKind, ResizeOptions> = {
  logo: { width: 512, height: 512, fit: 'inside' },
  hero: { width: 2000 },
  gallery: { width: 1600, height: 1600, fit: 'inside' },
};

/** Fotos subidas y nunca usadas se borran pasado este tiempo. */
const ORPHAN_MS = 24 * 60 * 60 * 1000;

type ImageMeta = Pick<Image, '_id' | 'width' | 'height'>;
const META = { _id: 1, width: 1, height: 1, kind: 1 } as const;

@Injectable()
export class PageImages {
  constructor(@InjectModel(M.Image) private readonly images: Model<Image>) {}

  /** Procesa (gira, achica, WebP sin metadatos) y guarda la foto. */
  async upload(
    businessId: Types.ObjectId | string,
    kind: ImageKind,
    input: Buffer,
  ): Promise<Image> {
    let out: { data: Buffer; info: OutputInfo };
    try {
      const img = sharp(input, { limitInputPixels: 60_000_000 });
      const { format } = await img.metadata();
      if (!format || !INPUT_FORMATS.has(format)) throw new Error(format);
      out = await img
        .rotate()
        .resize({ ...SIZES[kind], withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer({ resolveWithObject: true });
    } catch {
      throw fieldError(
        'file',
        'No pudimos leer la foto. Probá con un JPG, PNG o WebP.',
      );
    }
    const doc = await this.images.create({
      businessId,
      kind,
      contentType: 'image/webp',
      data: out.data,
      width: out.info.width,
      height: out.info.height,
      bytes: out.info.size,
    });
    return doc.toObject();
  }

  toDto(slug: string, img: ImageMeta): PageImage {
    const id = img._id.toString();
    return {
      id,
      url: `/api/v1/public/businesses/${slug}/images/${id}`,
      width: img.width,
      height: img.height,
    };
  }

  /** Datos (sin el binario) de las fotos pedidas, en un Map por id. */
  async meta(
    businessId: Types.ObjectId | string,
    ids: (Types.ObjectId | string | undefined | null)[],
  ): Promise<Map<string, ImageMeta & { kind: ImageKind }>> {
    const wanted = ids.filter((x): x is Types.ObjectId | string => !!x);
    if (!wanted.length) return new Map();
    const found = await this.images
      .find({ businessId, _id: { $in: wanted } }, META)
      .lean();
    return new Map(found.map((i) => [i._id.toString(), i]));
  }

  /** Valida que cada id sea una foto del negocio del tipo esperado. */
  async assertKinds(
    businessId: Types.ObjectId | string,
    refs: { path: string; id: string; kind: ImageKind }[],
  ): Promise<void> {
    const found = await this.meta(
      businessId,
      refs.map((r) => r.id),
    );
    for (const r of refs) {
      if (found.get(r.id)?.kind !== r.kind) {
        throw fieldError(r.path, 'Foto inválida: volvé a subirla');
      }
    }
  }

  /** Borra las que dejaron de usarse y las subidas sin usar hace más de 24 h. */
  async cleanup(
    businessId: Types.ObjectId | string,
    keep: string[],
    dropped: string[],
  ): Promise<void> {
    const toDrop = dropped.filter((id) => !keep.includes(id));
    await this.images.deleteMany({
      businessId,
      _id: { $nin: keep },
      $or: [
        { _id: { $in: toDrop } },
        { createdAt: { $lt: new Date(Date.now() - ORPHAN_MS) } },
      ],
    });
  }

  /** El archivo, para servirlo en la página pública. */
  async file(
    businessId: Types.ObjectId | string,
    id: string,
  ): Promise<{ data: Buffer; contentType: string } | null> {
    // Sin lean: con lean el binario llega como `Binary` de MongoDB, no Buffer.
    const doc = await this.images.findOne(
      { businessId, _id: id },
      { data: 1, contentType: 1 },
    );
    return doc ? { data: doc.data, contentType: doc.contentType } : null;
  }
}
