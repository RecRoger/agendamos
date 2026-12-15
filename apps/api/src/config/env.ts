import { z } from 'zod';

/**
 * Variables de entorno de la API y el worker.
 * Se validan al arrancar: si falta o está mal una, el proceso no levanta.
 */
export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  MONGODB_URI: z.string().startsWith('mongodb'),
  REDIS_URL: z.string().startsWith('redis'),
  /** Origen de la web: CORS y base de los links en emails. */
  WEB_ORIGIN: z.url().default('http://localhost:4200'),
  JWT_ACCESS_SECRET: z.string().min(32, 'Usar al menos 32 caracteres'),
  JWT_REFRESH_SECRET: z.string().min(32, 'Usar al menos 32 caracteres'),
  SMTP_URL: z.string().startsWith('smtp').default('smtp://localhost:1025'),
  MAIL_FROM: z.string().default('Agendamos <no-reply@agendamos.local>'),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const detail = result.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Variables de entorno inválidas:\n${detail}`);
  }
  if (
    result.data.NODE_ENV === 'production' &&
    result.data.JWT_ACCESS_SECRET === result.data.JWT_REFRESH_SECRET
  ) {
    throw new Error(
      'JWT_ACCESS_SECRET y JWT_REFRESH_SECRET deben ser distintos',
    );
  }
  return result.data;
}
