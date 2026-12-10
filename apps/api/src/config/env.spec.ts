import { validateEnv } from './env.js';

describe('validateEnv', () => {
  const base = {
    MONGODB_URI: 'mongodb://localhost:27017/agendamos',
    REDIS_URL: 'redis://localhost:6379',
  };

  it('aplica valores por defecto', () => {
    const env = validateEnv(base);
    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.WEB_ORIGIN).toBe('http://localhost:4200');
  });

  it('falla con un mensaje claro si falta una variable', () => {
    expect(() => validateEnv({ REDIS_URL: base.REDIS_URL })).toThrow(
      /MONGODB_URI/,
    );
  });
});
