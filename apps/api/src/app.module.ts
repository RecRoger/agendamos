import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AuthModule } from './auth/auth.module.js';
import { BusinessController } from './business/business.controller.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { AppConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthController } from './health/health.controller.js';
import { MailModule } from './mail/mail.module.js';
import { UsersController } from './users/users.controller.js';
import { UsersService } from './users/users.service.js';

@Module({
  imports: [AppConfigModule, DatabaseModule, MailModule, AuthModule],
  controllers: [HealthController, BusinessController, UsersController],
  providers: [UsersService, { provide: APP_FILTER, useClass: HttpExceptionFilter }],
})
export class AppModule {}
