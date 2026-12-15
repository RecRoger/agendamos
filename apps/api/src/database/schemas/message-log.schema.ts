import { Schema } from 'mongoose';
import {
  type Id,
  ObjectId,
  schemaOptions,
  type Timestamps,
  withTenant,
} from './common.js';
import { TEMPLATE_KINDS, type TemplateKind } from './template.schema.js';

export const MESSAGE_CHANNELS = ['email', 'whatsapp_link'] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];

export const MESSAGE_STATUSES = [
  'queued',
  'sent',
  'failed',
  'skipped',
] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export interface MessageLog extends Timestamps {
  _id: Id;
  businessId: Id;
  contactId: Id;
  bookingId?: Id;
  sessionId?: Id;
  templateId?: Id;
  kind: TemplateKind;
  channel: MessageChannel;
  to: string;
  /** Asunto renderizado. El cuerpo no se guarda (minimizar datos). */
  subject?: string;
  status: MessageStatus;
  providerMessageId?: string;
  error?: string;
  /** Usuario que lo envió; vacío = sistema. */
  sentBy?: Id;
  sentAt?: Date;
  /** Garantiza "una sola vez", ej. `reminder_24h:{bookingId}`. */
  dedupeKey?: string;
}

export const MessageLogSchema = withTenant(
  new Schema<MessageLog>(
    {
      contactId: { type: ObjectId, ref: 'Contact', required: true },
      bookingId: { type: ObjectId, ref: 'Booking' },
      sessionId: { type: ObjectId, ref: 'Session' },
      templateId: { type: ObjectId, ref: 'Template' },
      kind: { type: String, enum: TEMPLATE_KINDS, required: true },
      channel: { type: String, enum: MESSAGE_CHANNELS, required: true },
      to: { type: String, required: true },
      subject: String,
      status: { type: String, enum: MESSAGE_STATUSES, default: 'queued' },
      providerMessageId: String,
      error: String,
      sentBy: { type: ObjectId, ref: 'User' },
      sentAt: Date,
      dedupeKey: String,
    },
    schemaOptions,
  ),
);

MessageLogSchema.index(
  { dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } },
);
MessageLogSchema.index({ businessId: 1, contactId: 1, createdAt: -1 });
MessageLogSchema.index({ businessId: 1, createdAt: -1 });
