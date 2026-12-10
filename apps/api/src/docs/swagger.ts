import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { REFRESH_COOKIE } from '../auth/tokens.service.js';
import { registeredSchemas } from './registry.js';
import './responses.js'; // registra los modelos de respuesta

export const DOCS_PATH = 'api/docs';

/** Swagger UI en /api/docs y el JSON en /api/docs/openapi.json. */
export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Agendamos API')
    .setDescription(
      [
        'API de Agendamos. Diseño completo en `docs/api.md`.',
        '',
        '1. `POST /auth/signup` o `POST /auth/login` devuelve `accessToken`.',
        '2. Botón **Authorize** → pegar el token (sin "Bearer").',
        '3. El `businessId` sale siempre del token, nunca del body.',
        '',
        'Fechas en UTC (ISO 8601); montos en centavos.',
      ].join('\n'),
    )
    .setVersion('0.1')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
    .addCookieAuth(REFRESH_COOKIE)
    .build();

  const document = SwaggerModule.createDocument(app, config);
  document.components = {
    ...document.components,
    schemas: { ...document.components?.schemas, ...registeredSchemas() },
  };

  SwaggerModule.setup(DOCS_PATH, app, document, {
    jsonDocumentUrl: `${DOCS_PATH}/openapi.json`,
    customSiteTitle: 'Agendamos API',
    swaggerOptions: { persistAuthorization: true, tagsSorter: 'alpha' },
  });
}
