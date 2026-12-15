import { Schema } from 'mongoose';
import {
  type Id,
  schemaOptions,
  type Timestamps,
  withTenant,
} from './common.js';

export const IMAGE_KINDS = ['logo', 'hero', 'gallery'] as const;
export type ImageKind = (typeof IMAGE_KINDS)[number];

/** Foto de la página pública, ya procesada (WebP sin metadatos). No se edita. */
export interface Image extends Timestamps {
  _id: Id;
  businessId: Id;
  kind: ImageKind;
  contentType: string;
  data: Buffer;
  width: number;
  height: number;
  bytes: number;
}

export const ImageSchema = withTenant(
  new Schema<Image>(
    {
      kind: { type: String, enum: IMAGE_KINDS, required: true },
      contentType: { type: String, required: true },
      data: { type: Buffer, required: true },
      width: { type: Number, required: true },
      height: { type: Number, required: true },
      bytes: { type: Number, required: true },
    },
    schemaOptions,
  ),
);

ImageSchema.index({ businessId: 1, kind: 1 });
