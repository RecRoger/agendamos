import { getConnectionToken } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { createTestApp, type TestApp } from './helpers/test-app.js';

describe('Base de la API (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  }, 120_000);

  afterAll(() => t?.close());

  it('GET /api/v1/health responde ok sin login', async () => {
    await t
      .http()
      .get('/api/v1/health')
      .expect(200)
      .expect({ status: 'ok', mongo: 'up' });
  });

  it('una ruta protegida sin token responde 401 con el formato de error', async () => {
    const res = await t.http().get('/api/v1/me').expect(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('la base de tests soporta transacciones', async () => {
    const connection = t.app.get<Connection>(getConnectionToken());
    const items = connection.collection('tx_probe');

    await connection.transaction(async (session) => {
      await items.insertOne({ n: 1 }, { session });
    });
    await expect(
      connection.transaction(async (session) => {
        await items.insertOne({ n: 2 }, { session });
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');

    expect(await items.countDocuments()).toBe(1);
  });
});
