import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ActivitiesController } from './agenda/activities.controller.js';
import { AgendaRefs } from './agenda/agenda.refs.js';
import { SchedulesController } from './agenda/schedules.controller.js';
import { SessionGenerator } from './agenda/session-generator.js';
import { ActivityPlans } from './agenda/activity-plans.js';
import { ScheduleOps } from './agenda/schedule-ops.js';
import { SessionOps } from './agenda/session-ops.js';
import { SessionsController } from './agenda/sessions.controller.js';
import { AuthModule } from './auth/auth.module.js';
import { BusinessController } from './business/business.controller.js';
import { BusinessPages } from './business/business-pages.js';
import { PageController } from './business/page.controller.js';
import { PageImages } from './business/page-images.js';
import { PublicController } from './public/public.controller.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { AppConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthController } from './health/health.controller.js';
import { MailModule } from './mail/mail.module.js';
import { UsersController } from './users/users.controller.js';
import { UsersService } from './users/users.service.js';

@Module({
  imports: [AppConfigModule, DatabaseModule, MailModule, AuthModule],
  controllers: [
    HealthController,
    BusinessController,
    PageController,
    PublicController,
    UsersController,
    ActivitiesController,
    SchedulesController,
    SessionsController,
  ],
  providers: [
    UsersService,
    AgendaRefs,
    SessionGenerator,
    SessionOps,
    ScheduleOps,
    ActivityPlans,
    PageImages,
    BusinessPages,
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
