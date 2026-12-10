import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import type { Connection } from 'mongoose';
import request from 'supertest';
import type { App } from 'supertest/types.js';

describe('Base de la API (e2e)', () => {
  let replSet: MongoMemoryReplSet;
  let app: INestApplication<App>;

  beforeAll(async () => {
    // Replica set de un nodo: igual que Atlas, permite transacciones.
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    process.env.MONGODB_URI = replSet.getUri('agendamos-test');
    process.env.REDIS_URL = 'redis://localhost:6379';

    // Import dinámico: la config valida el entorno al importarse.
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await replSet?.stop();
  });

  it('GET /api/v1/health responde ok con la base arriba', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200)
      .expect({ status: 'ok', mongo: 'up' });
  });

  it('la base de tests soporta transacciones', async () => {
    const connection = app.get<Connection>(getConnectionToken());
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
