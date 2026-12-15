import type { ModelDefinition } from '@nestjs/mongoose';
import { ActivitySchema } from './schemas/activity.schema.js';
import { BookingSchema } from './schemas/booking.schema.js';
import { BusinessSchema } from './schemas/business.schema.js';
import { ImageSchema } from './schemas/image.schema.js';
import { ContactSchema } from './schemas/contact.schema.js';
import { MessageLogSchema } from './schemas/message-log.schema.js';
import { ScheduleSchema } from './schemas/schedule.schema.js';
import { SessionSchema } from './schemas/session.schema.js';
import { TemplateSchema } from './schemas/template.schema.js';
import { UserSchema } from './schemas/user.schema.js';

/** Nombre de modelo → colección (docs/modelo-datos.md). Usar con `@InjectModel(M.User)`. */
export const M = {
  Business: 'Business',
  User: 'User',
  Activity: 'Activity',
  Schedule: 'Schedule',
  Session: 'Session',
  Contact: 'Contact',
  Booking: 'Booking',
  Template: 'Template',
  MessageLog: 'MessageLog',
  Image: 'Image',
} as const;

export const MODEL_DEFINITIONS: ModelDefinition[] = [
  { name: M.Business, schema: BusinessSchema, collection: 'businesses' },
  { name: M.User, schema: UserSchema, collection: 'users' },
  { name: M.Activity, schema: ActivitySchema, collection: 'activities' },
  { name: M.Schedule, schema: ScheduleSchema, collection: 'schedules' },
  { name: M.Session, schema: SessionSchema, collection: 'sessions' },
  { name: M.Contact, schema: ContactSchema, collection: 'contacts' },
  { name: M.Booking, schema: BookingSchema, collection: 'bookings' },
  { name: M.Template, schema: TemplateSchema, collection: 'templates' },
  { name: M.MessageLog, schema: MessageLogSchema, collection: 'messageLogs' },
  { name: M.Image, schema: ImageSchema, collection: 'images' },
];

export type { Activity } from './schemas/activity.schema.js';
export type { Booking } from './schemas/booking.schema.js';
export type { Business } from './schemas/business.schema.js';
export type { Contact } from './schemas/contact.schema.js';
export type { Image } from './schemas/image.schema.js';
export type { MessageLog } from './schemas/message-log.schema.js';
export type { ScheduleRule } from './schemas/schedule.schema.js';
export type { ClassSession } from './schemas/session.schema.js';
export type { Template } from './schemas/template.schema.js';
export type { User } from './schemas/user.schema.js';
