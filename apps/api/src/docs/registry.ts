import { applyDecorators } from '@nestjs/common';
import { ApiBody, ApiParam, ApiResponse } from '@nestjs/swagger';
import { z } from 'zod';

/**
 * Registro de los esquemas Zod que aparecen en Swagger como modelos
 * (components/schemas). La misma definición valida y documenta.
 */
export const apiDocs = z.registry<{ id: string; description?: string }>();

/** Registra un esquema con nombre de modelo y lo devuelve sin cambios. */
export function named<T extends z.ZodType>(
  schema: T,
  id: string,
  description?: string,
): T {
  apiDocs.add(schema as z.ZodType, {
    id,
    ...(description ? { description } : {}),
  });
  return schema;
}

type OpenApiSchema = Record<string, unknown>;

/** `$ref` al modelo si está registrado; si no, el esquema en línea. */
function schemaOf(schema: z.ZodType): OpenApiSchema {
  const id = apiDocs.get(schema)?.id;
  if (id) return { $ref: `#/components/schemas/${id}` };
  return z.toJSONSchema(schema, {
    target: 'openapi-3.0',
    io: 'input',
  }) as OpenApiSchema;
}

/** Todos los modelos registrados, para `components.schemas`. */
export function registeredSchemas(): Record<string, OpenApiSchema> {
  const { schemas } = z.toJSONSchema(apiDocs, {
    target: 'openapi-3.0',
    io: 'input',
    uri: (id) => `#/components/schemas/${id}`,
  }) as { schemas: Record<string, OpenApiSchema> };
  for (const s of Object.values(schemas)) delete s.$id;
  return schemas;
}

// ---- Decoradores ----

export const ApiZodBody = (schema: z.ZodType) =>
  ApiBody({ schema: schemaOf(schema) as never });

export const ApiZodResponse = (
  status: number,
  schema: z.ZodType,
  description = 'OK',
) => ApiResponse({ status, description, schema: schemaOf(schema) as never });

export const ApiIdParam = (description = 'Identificador (ObjectId)') =>
  ApiParam({
    name: 'id',
    description,
    schema: { type: 'string', pattern: '^[a-f0-9]{24}$' },
  });

export const ApiTokenParam = (
  description = 'Token del link enviado por email',
) => ApiParam({ name: 'token', description, schema: { type: 'string' } });

const ERROR_DESCRIPTIONS: Record<number, string> = {
  400: 'VALIDATION_ERROR: datos inválidos',
  401: 'UNAUTHENTICATED / INVALID_CREDENTIALS',
  403: 'FORBIDDEN: rol sin permiso',
  404: 'NOT_FOUND / INVALID_TOKEN (también si es de otro negocio)',
  409: 'Conflicto de negocio (ver `error.code`)',
  429: 'RATE_LIMITED',
  503: 'DB_UNAVAILABLE: sin conexión a la base',
};

/** Respuestas de error posibles, todas con el formato `ApiError`. */
export function ApiErrors(...statuses: number[]) {
  return applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({
        status,
        description: ERROR_DESCRIPTIONS[status] ?? 'Error',
        schema: { $ref: '#/components/schemas/ApiError' },
      }),
    ),
  );
}
