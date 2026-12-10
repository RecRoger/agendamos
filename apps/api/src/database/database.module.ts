import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import type { Env } from '../config/env.js';
import { MODEL_DEFINITIONS } from './models.js';

const models = MongooseModule.forFeature(MODEL_DEFINITIONS);

/** Conexión y los 9 modelos, disponibles en toda la app con `@InjectModel(M.X)`. */
@Global()
@Module({
  imports: [
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        uri: config.get('MONGODB_URI', { infer: true }),
        // Los índices se crean desde el código en desarrollo y tests;
        // en producción se crean con un script controlado.
        autoIndex: config.get('NODE_ENV', { infer: true }) !== 'production',
      }),
    }),
    models,
  ],
  exports: [models],
})
export class DatabaseModule {}
