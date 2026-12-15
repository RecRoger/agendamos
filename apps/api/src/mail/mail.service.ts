import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { EMAIL_QUEUE, type EmailJob } from './queues.js';

/** Encola emails; el worker los envía. Los tests lo reemplazan por un doble. */
@Injectable()
export class MailService {
  constructor(
    @InjectQueue(EMAIL_QUEUE) private readonly queue: Queue<EmailJob>,
  ) {}

  async send(email: EmailJob): Promise<void> {
    await this.queue.add('send', email);
  }
}
