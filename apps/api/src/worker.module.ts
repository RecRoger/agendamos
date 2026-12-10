import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { AppConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import type { Env } from './config/env.js';

/**
 * Proceso worker: ejecuta los jobs de BullMQ (emails, recordatorios,
 * generación de sesiones). Las colas y procesadores se agregan por fase.
 */
@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        connection: { url: config.get('REDIS_URL', { infer: true }) },
      }),
    }),
  ],
})
export class WorkerModule {}
