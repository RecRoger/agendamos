import { validateEnv } from './env.js';

describe('validateEnv', () => {
  const base = {
    MONGODB_URI: 'mongodb://localhost:27017/agendamos',
    REDIS_URL: 'redis://localhost:6379',
    JWT_ACCESS_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'b'.repeat(32),
  };

  it('aplica valores por defecto', () => {
    const env = validateEnv(base);
    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.WEB_ORIGIN).toBe('http://localhost:4200');
    expect(env.SMTP_URL).toBe('smtp://localhost:1025');
  });

  it('falla con un mensaje claro si falta una variable', () => {
    const { MONGODB_URI: _omit, ...rest } = base;
    expect(() => validateEnv(rest)).toThrow(/MONGODB_URI/);
  });

  it('exige secretos JWT largos', () => {
    expect(() => validateEnv({ ...base, JWT_ACCESS_SECRET: 'corto' })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
  });

  it('en producción exige secretos JWT distintos', () => {
    const same = 'c'.repeat(32);
    expect(() =>
      validateEnv({
        ...base,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: same,
        JWT_REFRESH_SECRET: same,
      }),
    ).toThrow(/distintos/);
  });
});
