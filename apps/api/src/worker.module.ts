import { Module } from '@nestjs/common';
import { SessionGenerator } from './agenda/session-generator.js';
import {
  SessionsProcessor,
  SessionsScheduler,
  sessionsQueue,
} from './agenda/sessions.queue.js';
import { AppConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { EmailProcessor } from './mail/email.processor.js';
import { bullRoot, emailQueue } from './mail/queues.js';

/**
 * Proceso worker: ejecuta los jobs de BullMQ (emails y generación diaria de
 * sesiones; luego recordatorios).
 */
@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    bullRoot,
    emailQueue,
    sessionsQueue,
  ],
  providers: [
    EmailProcessor,
    SessionGenerator,
    SessionsProcessor,
    SessionsScheduler,
  ],
})
export class WorkerModule {}
