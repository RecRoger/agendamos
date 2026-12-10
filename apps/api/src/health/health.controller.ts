import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Connection } from 'mongoose';
import type { HealthResponse } from '@agendamos/shared';
import { Public } from '../auth/decorators.js';
import { ApiErrors, ApiZodResponse } from '../docs/registry.js';
import { HealthSchema } from '../docs/responses.js';

@ApiTags('Sistema')
@Controller('health')
@Public()
export class HealthController {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  @Get()
  @ApiOperation({ summary: 'Estado de la API y la base de datos' })
  @ApiZodResponse(200, HealthSchema)
  @ApiErrors(503)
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
