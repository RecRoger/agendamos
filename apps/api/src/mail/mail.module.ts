import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service.js';
import { bullRoot, emailQueue } from './queues.js';

@Global()
@Module({
  imports: [bullRoot, emailQueue],
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
