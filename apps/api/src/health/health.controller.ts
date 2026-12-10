import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import type { HealthResponse } from '@agendamos/shared';

@Controller('health')
export class HealthController {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  @Get()
  async check(): Promise<HealthResponse> {
    try {
      await this.connection.db?.admin().ping();
    } catch {
      throw new ServiceUnavailableException({
        error: { code: 'DB_UNAVAILABLE', message: 'Sin conexión a la base' },
      });
    }
    return { status: 'ok', mongo: 'up' };
  }
}
