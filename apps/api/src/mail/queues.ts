import { BullModule } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { Env } from '../config/env.js';

export const EMAIL_QUEUE = 'email';

/**
 * Conexión a Redis compartida por la API (encola) y el worker (procesa).
 * En ESM, BullMQ necesita recibir el cliente ioredis ya creado.
 */
export const bullRoot = BullModule.forRootAsync({
  inject: [ConfigService],
  useFactory: (config: ConfigService<Env, true>) => ({
    connection: new Redis(config.get('REDIS_URL', { infer: true }), {
      // Requerido por los workers de BullMQ (comandos bloqueantes).
      maxRetriesPerRequest: null,
    }),
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: 30_000 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    },
  }),
});

export const emailQueue = BullModule.registerQueue({ name: EMAIL_QUEUE });

export interface EmailJob {
  to: string;
  subject: string;
  text: string;
}
