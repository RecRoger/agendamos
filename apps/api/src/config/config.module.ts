import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './env.js';

/** Config global compartida por la API y el worker. Lee `.env` en desarrollo. */
export const AppConfigModule = ConfigModule.forRoot({
  isGlobal: true,
  cache: true,
  envFilePath: ['.env'],
  validate: validateEnv,
});
