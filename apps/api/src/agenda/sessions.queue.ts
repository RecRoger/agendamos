import { BullModule, InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type { Queue } from 'bullmq';
import { SessionGenerator } from './session-generator.js';

export const SESSIONS_QUEUE = 'sessions';
export const sessionsQueue = BullModule.registerQueue({ name: SESSIONS_QUEUE });

/** Worker: genera las sesiones que faltan de todas las series. */
@Processor(SESSIONS_QUEUE)
export class SessionsProcessor extends WorkerHost {
  private readonly logger = new Logger(SessionsProcessor.name);

  constructor(private readonly generator: SessionGenerator) {
    super();
  }

  async process(): Promise<{ created: number }> {
    const created = await this.generator.generateAll();
    this.logger.log(`sessions.generate: ${created} sesiones nuevas`);
    return { created };
  }
}

/** Registra el job diario (03:00 UTC). Es idempotente: se puede llamar en cada arranque. */
@Injectable()
export class SessionsScheduler implements OnApplicationBootstrap {
  constructor(@InjectQueue(SESSIONS_QUEUE) private readonly queue: Queue) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'sessions.generate',
      { pattern: '0 3 * * *', tz: 'UTC' },
      { name: 'generate' },
    );
  }
}
