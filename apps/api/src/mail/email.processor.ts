import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import nodemailer, { type Transporter } from 'nodemailer';
import type { Env } from '../config/env.js';
import { EMAIL_QUEUE, type EmailJob } from './queues.js';

/** Corre en el worker: envía por SMTP (Mailpit en local). */
@Processor(EMAIL_QUEUE)
export class EmailProcessor extends WorkerHost {
  private readonly logger = new Logger(EmailProcessor.name);
  private readonly transport: Transporter;
  private readonly from: string;

  constructor(config: ConfigService<Env, true>) {
    super();
    this.transport = nodemailer.createTransport(
      config.get('SMTP_URL', { infer: true }),
    );
    this.from = config.get('MAIL_FROM', { infer: true });
  }

  async process(job: Job<EmailJob>): Promise<{ messageId: string }> {
    const { to, subject, text } = job.data;
    const info = await this.transport.sendMail({
      from: this.from,
      to,
      subject,
      text,
    });
    this.logger.log(`Email ${job.id} enviado (${subject})`);
    return { messageId: info.messageId };
  }
}
