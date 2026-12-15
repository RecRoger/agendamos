import { GALLERY_LAYOUTS } from '@agendamos/shared';
import { z } from 'zod';
import { zEmail, zObjectId } from '../common/zod.pipe.js';
import { GALLERY_MAX } from '../database/schemas/business.schema.js';

const zHttpUrl = z.url({
  protocol: /^https?$/,
  error: 'Link inválido (empezá con https://)',
});

/** "@taller" o "taller" → https://instagram.com/taller; un link queda igual. */
export const zInstagram = z
  .string()
  .trim()
  .max(200)
  .transform((v) => {
    const user = /^@?([\w.]{1,30})$/.exec(v)?.[1];
    return user && !v.includes('://') ? `https://instagram.com/${user}` : v;
  })
  .pipe(zHttpUrl.or(z.literal('')));

/** Un número ("+54 9 11 …") → https://wa.me/54911…; un link queda igual. */
export const zWhatsapp = z
  .string()
  .trim()
  .max(200)
  .transform((v) =>
    /^\+?[\d\s()-]{6,}$/.test(v) ? `https://wa.me/${v.replace(/\D/g, '')}` : v,
  )
  .pipe(zHttpUrl.or(z.literal('')));

export const pageSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    subtitle: z.string().trim().max(90),
    bio: z.string().trim().max(500),
    logoId: zObjectId.nullable(),
    heroId: zObjectId.nullable(),
    gallery: z
      .array(zObjectId)
      .max(GALLERY_MAX, `Hasta ${GALLERY_MAX} fotos`)
      .refine((v) => new Set(v).size === v.length, 'Hay fotos repetidas'),
    galleryLayout: z.enum(GALLERY_LAYOUTS),
    contact: z
      .object({
        email: zEmail.or(z.literal('')),
        instagram: zInstagram,
        whatsapp: zWhatsapp,
      })
      .strict(),
  })
  .strict();
