import { getConnectionToken } from '@nestjs/mongoose';
import { type Connection, Types } from 'mongoose';
import { MissingTenantError } from '../src/common/tenant.plugin.js';
import { M, MODEL_DEFINITIONS } from '../src/database/models.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

describe('Modelos (e2e)', () => {
  let t: TestApp;
  let connection: Connection;

  beforeAll(async () => {
    t = await createTestApp();
    connection = t.app.get<Connection>(getConnectionToken());
  }, 120_000);

  afterAll(() => t?.close());

  it('los 9 modelos crean sus colecciones e índices sin errores', async () => {
    for (const def of MODEL_DEFINITIONS) {
      const model = connection.model(def.name);
      await model.createCollection();
      await model.syncIndexes();
    }
    const names = (await connection.db!.listCollections().toArray()).map(
      (c) => c.name,
    );
    expect(names).toEqual(
      expect.arrayContaining([
        'businesses',
        'users',
        'activities',
        'schedules',
        'sessions',
        'contacts',
        'bookings',
        'templates',
        'messageLogs',
      ]),
    );
  });

  describe('filtro obligatorio por negocio', () => {
    it('falla una consulta sin businessId', async () => {
      const activities = connection.model(M.Activity);
      await expect(activities.find({ active: true })).rejects.toBeInstanceOf(
        MissingTenantError,
      );
      await expect(
        activities.updateMany({}, { active: false }),
      ).rejects.toBeInstanceOf(MissingTenantError);
      await expect(
        activities.aggregate([{ $match: {} }]),
      ).rejects.toBeInstanceOf(MissingTenantError);
    });

    it('acepta la consulta con businessId', async () => {
      const activities = connection.model(M.Activity);
      await expect(
        activities.find({ businessId: new Types.ObjectId() }),
      ).resolves.toEqual([]);
    });

    it('permite la excepción explícita skipTenant', async () => {
      const activities = connection.model(M.Activity);
      await expect(
        activities.find({ active: true }).setOptions({ skipTenant: true }),
      ).resolves.toEqual([]);
    });

    it('businesses no lleva el filtro (es la raíz de cada negocio)', async () => {
      await expect(
        connection.model(M.Business).find({}),
      ).resolves.toBeDefined();
    });

    it('no se puede crear un documento sin businessId', async () => {
      await expect(
        connection
          .model(M.Activity)
          .create({ name: 'Torno', durationMin: 90, defaultCapacity: 6 }),
      ).rejects.toThrow(/businessId/);
    });
  });

  it('una reserva por sesión y contacto (índice único)', async () => {
    const bookings = connection.model(M.Booking);
    await bookings.syncIndexes();
    const base = {
      businessId: new Types.ObjectId(),
      sessionId: new Types.ObjectId(),
      contactId: new Types.ObjectId(),
      activityId: new Types.ObjectId(),
      sessionStartAt: new Date(),
      source: 'public',
    };
    await bookings.create({ ...base, accessTokenHash: 'a' });
    await expect(
      bookings.create({ ...base, accessTokenHash: 'b' }),
    ).rejects.toMatchObject({
      code: 11000,
    });
  });
});
