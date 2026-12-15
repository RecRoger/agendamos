import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type {
  BusinessPageDto,
  BusinessPageInput,
  PageContact,
  PublicBusiness,
} from '@agendamos/shared';
import type { Model, Types } from 'mongoose';
import { notFound } from '../common/errors.js';
import { type Business, M } from '../database/models.js';
import { PageImages } from './page-images.js';

type PageView = PublicBusiness['page'];

/** Página pública del negocio: lectura para el panel y el link, y guardado. */
@Injectable()
export class BusinessPages {
  constructor(
    @InjectModel(M.Business) private readonly businesses: Model<Business>,
    private readonly images: PageImages,
  ) {}

  contact(b: Business): PageContact {
    return {
      email: b.contact?.email ?? '',
      instagram: b.contact?.instagram ?? '',
      whatsapp: b.contact?.whatsapp ?? '',
    };
  }

  /** Textos y fotos. Una foto que ya no existe se omite. */
  async view(b: Business): Promise<PageView> {
    const p = b.page;
    const ids = [p?.logoId, p?.heroId, ...(p?.gallery ?? [])];
    const found = await this.images.meta(b._id, ids);
    const pick = (id?: { toString(): string }) => {
      const img = id && found.get(id.toString());
      return img ? this.images.toDto(b.slug, img) : null;
    };
    return {
      subtitle: p?.subtitle ?? '',
      bio: p?.bio ?? '',
      logo: pick(p?.logoId),
      hero: pick(p?.heroId),
      gallery: (p?.gallery ?? [])
        .map((id) => pick(id))
        .filter((x) => x !== null),
      galleryLayout: p?.galleryLayout ?? 'collage',
    };
  }

  async get(businessId: Types.ObjectId): Promise<BusinessPageDto> {
    const b = await this.businesses.findById(businessId).lean();
    if (!b) throw notFound('Negocio');
    return this.dto(b);
  }

  /** Guarda y publica. Después borra las fotos que dejaron de usarse. */
  async save(
    businessId: Types.ObjectId,
    input: BusinessPageInput,
  ): Promise<BusinessPageDto> {
    const before = await this.businesses.findById(businessId).lean();
    if (!before) throw notFound('Negocio');

    await this.images.assertKinds(businessId, [
      ...(input.logoId
        ? [{ path: 'logoId', id: input.logoId, kind: 'logo' as const }]
        : []),
      ...(input.heroId
        ? [{ path: 'heroId', id: input.heroId, kind: 'hero' as const }]
        : []),
      ...input.gallery.map((id, i) => ({
        path: `gallery.${i}`,
        id,
        kind: 'gallery' as const,
      })),
    ]);

    const set: Record<string, unknown> = {
      name: input.name,
      'page.galleryLayout': input.galleryLayout,
      'page.gallery': input.gallery,
    };
    const unset: Record<string, ''> = {};
    const put = (path: string, value: string | null) => {
      if (value) set[path] = value;
      else unset[path] = '';
    };
    put('page.subtitle', input.subtitle);
    put('page.bio', input.bio);
    put('page.logoId', input.logoId);
    put('page.heroId', input.heroId);
    put('contact.email', input.contact.email);
    put('contact.instagram', input.contact.instagram);
    put('contact.whatsapp', input.contact.whatsapp);

    const after = await this.businesses
      .findByIdAndUpdate(
        businessId,
        { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
        { returnDocument: 'after', runValidators: true },
      )
      .lean();
    if (!after) throw notFound('Negocio');

    const ids = (p?: Business['page']) =>
      [p?.logoId, p?.heroId, ...(p?.gallery ?? [])]
        .filter((x) => !!x)
        .map(String);
    await this.images.cleanup(businessId, ids(after.page), ids(before.page));
    return this.dto(after);
  }

  private async dto(b: Business): Promise<BusinessPageDto> {
    return {
      name: b.name,
      slug: b.slug,
      ...(await this.view(b)),
      contact: this.contact(b),
    };
  }
}
