import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { EmailProcessor } from './mail/email.processor.js';
import { bullRoot, emailQueue } from './mail/queues.js';

/**
 * Proceso worker: ejecuta los jobs de BullMQ (emails; luego recordatorios
 * y generación de sesiones).
 */
@Module({
  imports: [AppConfigModule, DatabaseModule, bullRoot, emailQueue],
  providers: [EmailProcessor],
})
export class WorkerModule {}
