import { getModelToken } from '@nestjs/mongoose';
import { DateTime } from 'luxon';
import { type Model, Types } from 'mongoose';
import type { Booking, ClassSession } from '../src/database/models.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const TZ = 'America/Argentina/Buenos_Aires';
const API = '/api/v1';

interface SessionBody {
  id: string;
  startAt: string;
  endAt: string;
  status: string;
  capacity: number;
  note: string | null;
  tutor: { id: string } | null;
  scheduleId: string | null;
}

describe('Agenda: editar, cancelar y terminar (e2e)', () => {
  let t: TestApp;
  let owner: string;
  let ownerId: string;
  let activityId: string;
  let sessions: Model<ClassSession>;
  let bookings: Model<Booking>;

  const auth = () => ({ Authorization: `Bearer ${owner}` });
  // Lunes de dentro de dos semanas: todo lo que se crea es futuro.
  const monday = DateTime.now().setZone(TZ).startOf('week').plus({ weeks: 2 });
  const local = (iso: string) => DateTime.fromISO(iso, { zone: TZ });

  async function list(weeks = 6): Promise<SessionBody[]> {
    const res = await t
      .http()
      .get(`${API}/sessions`)
      .query({
        from: monday.toUTC().toISO(),
        to: monday.plus({ weeks }).toUTC().toISO(),
      })
      .set(auth())
      .expect(200);
    return res.body.items;
  }

  async function series(body: Record<string, unknown>) {
    const res = await t
      .http()
      .post(`${API}/schedules`)
      .set(auth())
      .send({
        activityId,
        startTime: '18:00',
        startsOn: monday.toISODate(),
        ...body,
      })
      .expect(201);
    return res.body.schedule as { id: string };
  }

  /** Reserva confirmada cargada directo en la base (la API llega en la fase 4). */
  async function book(
    sessionId: string,
    source: 'public' | 'recovery' = 'public',
  ) {
    const s = await sessions
      .findById(sessionId)
      .setOptions({ skipTenant: true });
    await sessions
      .updateOne({ _id: s!._id }, { $inc: { bookedCount: 1 } })
      .setOptions({ skipTenant: true });
    return bookings.create({
      businessId: s!.businessId,
      sessionId: s!._id,
      contactId: new Types.ObjectId(),
      activityId: s!.activityId,
      sessionStartAt: s!.startAt,
      source,
      accessTokenHash: new Types.ObjectId().toString(),
      payment: { status: 'pending', amountPaid: 0 },
    });
  }

  beforeAll(async () => {
    t = await createTestApp();
    sessions = t.app.get(getModelToken('Session'));
    bookings = t.app.get(getModelToken('Booking'));
    const res = await t
      .http()
      .post(`${API}/auth/signup`)
      .send({
        businessName: 'Estudio Edición',
        timezone: TZ,
        ownerName: 'Ana Dueña',
        email: 'ana@edicion.test',
        password: 'barro-y-torno-2027',
      })
      .expect(201);
    owner = res.body.accessToken;
    ownerId = res.body.user.id;
    const act = await t
      .http()
      .post(`${API}/activities`)
      .set(auth())
      .send({ name: 'Torno', durationMin: 120, defaultCapacity: 6 })
      .expect(201);
    activityId = act.body.id;
  }, 120_000);

  afterAll(() => t?.close());

  describe('sesiones', () => {
    let id: string;

    beforeAll(async () => {
      const res = await t
        .http()
        .post(`${API}/sessions`)
        .set(auth())
        .send({
          activityId,
          tutorId: ownerId,
          startAt: monday.set({ hour: 10 }).toUTC().toISO(),
        })
        .expect(201);
      id = res.body.id;
    });

    it('edita horario, duración, cupo, nota y responsable', async () => {
      const startAt = monday.plus({ days: 1 }).set({ hour: 11 });
      const res = await t
        .http()
        .patch(`${API}/sessions/${id}`)
        .set(auth())
        .send({
          startAt: startAt.toUTC().toISO(),
          durationMin: 90,
          capacity: 8,
          note: 'Traer delantal',
          tutorId: null,
        })
        .expect(200);
      const s = res.body as SessionBody;
      expect(s.startAt).toBe(startAt.toUTC().toISO());
      expect(Date.parse(s.endAt) - Date.parse(s.startAt)).toBe(90 * 60_000);
      expect(s).toMatchObject({
        capacity: 8,
        note: 'Traer delantal',
        tutor: null,
      });

      const cleared = await t
        .http()
        .patch(`${API}/sessions/${id}`)
        .set(auth())
        .send({ note: '' })
        .expect(200);
      expect(cleared.body.note).toBeNull();
    });

    it('no deja el cupo por debajo de los lugares ocupados', async () => {
      await book(id);
      await book(id);
      const res = await t
        .http()
        .patch(`${API}/sessions/${id}`)
        .set(auth())
        .send({ capacity: 1 })
        .expect(409);
      expect(res.body.error.code).toBe('CAPACITY_BELOW_BOOKED');
    });

    it('al mover la sesión actualiza la fecha copiada en las reservas', async () => {
      const startAt = monday.plus({ days: 2 }).set({ hour: 9 });
      await t
        .http()
        .patch(`${API}/sessions/${id}`)
        .set(auth())
        .send({ startAt: startAt.toUTC().toISO() })
        .expect(200);
      const b = await bookings
        .find({ sessionId: id })
        .setOptions({ skipTenant: true })
        .lean();
      expect(
        b.every((x) => x.sessionStartAt.getTime() === startAt.toMillis()),
      ).toBe(true);
    });

    it('cancela la sesión y sus reservas con crédito', async () => {
      await book(id, 'recovery');
      const res = await t
        .http()
        .post(`${API}/sessions/${id}/cancel`)
        .set(auth())
        .expect(200);
      expect(res.body.cancelledBookings).toBe(3);
      expect(res.body.session.status).toBe('cancelled');

      const b = await bookings
        .find({ sessionId: id })
        .setOptions({ skipTenant: true })
        .lean();
      const start = Date.parse(res.body.session.startAt);
      for (const x of b) {
        expect(x).toMatchObject({
          status: 'cancelled',
          cancelledBy: 'session_cancelled',
          cancelledInTime: true,
        });
        if (x.source === 'recovery') expect(x.recoverableUntil).toBeUndefined();
        else
          expect(x.recoverableUntil?.getTime()).toBe(start + 30 * 86_400_000);
      }

      await t
        .http()
        .post(`${API}/sessions/${id}/cancel`)
        .set(auth())
        .expect(409);
      await t
        .http()
        .patch(`${API}/sessions/${id}`)
        .set(auth())
        .send({ capacity: 3 })
        .expect(409);
    });
  });

  describe('series', () => {
    it('cambiar la hora mueve las sesiones, salvo las editadas a mano', async () => {
      const s = await series({ weekdays: [1], occurrences: 3 });
      const before = (await list()).filter((x) => x.scheduleId === s.id);
      const edited = before[1];
      await t
        .http()
        .patch(`${API}/sessions/${edited.id}`)
        .set(auth())
        .send({ note: 'Con invitada' })
        .expect(200);

      const res = await t
        .http()
        .patch(`${API}/schedules/${s.id}`)
        .set(auth())
        .send({ startTime: '19:30', capacity: 4 })
        .expect(200);
      expect(res.body.affectedSessions).toBe(2);

      const after = (await list()).filter((x) => x.scheduleId === s.id);
      expect(after.map((x) => local(x.startAt).toFormat('HH:mm'))).toEqual([
        '19:30',
        '18:00',
        '19:30',
      ]);
      expect(after.map((x) => x.capacity)).toEqual([4, 6, 4]);
    });

    it('copia la nota a las sesiones y la borra con texto vacío', async () => {
      const s = await series({
        weekdays: [2],
        occurrences: 2,
        note: 'Traer delantal',
      });
      const mine = async () =>
        (await list()).filter((x) => x.scheduleId === s.id);
      expect((await mine()).map((x) => x.note)).toEqual([
        'Traer delantal',
        'Traer delantal',
      ]);

      const res = await t
        .http()
        .patch(`${API}/schedules/${s.id}`)
        .set(auth())
        .send({ note: '' })
        .expect(200);
      expect(res.body.schedule.note).toBeNull();
      expect((await mine()).map((x) => x.note)).toEqual([null, null]);
    });

    it('cambiar los días quita las fechas que sobran y crea las nuevas', async () => {
      const s = await series({
        weekdays: [2],
        occurrences: 3,
        startTime: '08:00',
      });
      const tuesdays = (await list()).filter((x) => x.scheduleId === s.id);
      await book(tuesdays[2].id); // esta tiene reserva: se cancela, no se borra

      const res = await t
        .http()
        .patch(`${API}/schedules/${s.id}`)
        .set(auth())
        .send({ weekdays: [4] })
        .expect(200);
      expect(res.body.cancelledBookings).toBe(1);

      const after = (await list()).filter((x) => x.scheduleId === s.id);
      const days = after.map((x) => [local(x.startAt).weekday, x.status]);
      // endsOn quedó en el 3.er martes: jueves 1 y 2, más el martes cancelado.
      expect(days).toEqual([
        [4, 'scheduled'],
        [4, 'scheduled'],
        [2, 'cancelled'],
      ]);
    });

    it('rechaza un cupo menor que las reservas de alguna sesión', async () => {
      const s = await series({ weekdays: [3], occurrences: 2 });
      const [first] = (await list()).filter((x) => x.scheduleId === s.id);
      await book(first.id);
      await book(first.id);
      const res = await t
        .http()
        .patch(`${API}/schedules/${s.id}`)
        .set(auth())
        .send({ capacity: 1 })
        .expect(409);
      expect(res.body.error.code).toBe('CAPACITY_BELOW_BOOKED');
    });

    it('terminar quita las posteriores y extender vuelve a generar', async () => {
      const s = await series({ weekdays: [5], startTime: '07:00' });
      const all = (await list()).filter((x) => x.scheduleId === s.id);
      expect(all.length).toBeGreaterThanOrEqual(4);

      const end = await t
        .http()
        .post(`${API}/schedules/${s.id}/end`)
        .set(auth())
        .send({ endsOn: monday.plus({ weeks: 1, days: 4 }).toISODate() })
        .expect(200);
      expect(end.body.schedule.endsOn).toBe(
        monday.plus({ weeks: 1, days: 4 }).toISODate(),
      );
      expect((await list()).filter((x) => x.scheduleId === s.id)).toHaveLength(
        2,
      );

      await t
        .http()
        .post(`${API}/schedules/${s.id}/end`)
        .set(auth())
        .send({ endsOn: monday.plus({ weeks: 3, days: 4 }).toISODate() })
        .expect(200);
      expect((await list()).filter((x) => x.scheduleId === s.id)).toHaveLength(
        4,
      );
    });
  });
});
