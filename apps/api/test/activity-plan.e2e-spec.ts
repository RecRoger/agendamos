import { getModelToken } from '@nestjs/mongoose';
import { DateTime } from 'luxon';
import { type Model, Types } from 'mongoose';
import type { Booking, ClassSession, Contact } from '../src/database/models.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const TZ = 'America/Argentina/Buenos_Aires';
const API = '/api/v1';

interface ScheduleBody {
  id: string;
  weekdays: number[];
  intervalWeeks: number;
  startTime: string;
  endsOn: string | null;
  tutorId: string | null;
  capacity: number;
  durationMin: number;
  active: boolean;
}

describe('Actividades: horarios y resumen (e2e)', () => {
  let t: TestApp;
  let owner: string;
  let ownerId: string;
  let sessions: Model<ClassSession>;
  let bookings: Model<Booking>;
  let contacts: Model<Contact>;

  const auth = () => ({ Authorization: `Bearer ${owner}` });
  const today = DateTime.now().setZone(TZ).toISODate()!;

  async function activity(name: string) {
    const res = await t
      .http()
      .post(`${API}/activities`)
      .set(auth())
      .send({ name, durationMin: 120, defaultCapacity: 6 })
      .expect(201);
    return res.body.id as string;
  }

  async function plan(id: string, body: Record<string, unknown>, status = 200) {
    const res = await t
      .http()
      .put(`${API}/activities/${id}/plan`)
      .set(auth())
      .send({ intervalWeeks: 1, endsOn: null, tutorId: null, ...body })
      .expect(status);
    return res.body as {
      schedules: ScheduleBody[];
      affectedSessions: number;
      cancelledBookings: number;
      error?: { code: string };
    };
  }

  const future = (activityId: string) =>
    sessions
      .find({
        activityId: new Types.ObjectId(activityId),
        status: 'scheduled',
        startAt: { $gt: new Date() },
      })
      .setOptions({ skipTenant: true })
      .sort({ startAt: 1 })
      .lean();

  async function book(sessionId: Types.ObjectId, name: string) {
    const s = (await sessions
      .findById(sessionId)
      .setOptions({ skipTenant: true })
      .lean())!;
    await sessions
      .updateOne({ _id: s._id }, { $inc: { bookedCount: 1 } })
      .setOptions({ skipTenant: true });
    const c = await contacts.create({
      businessId: s.businessId,
      name,
      email: `${name.toLowerCase().replace(/\W/g, '')}@personas.test`,
      phone: '+5491122334455',
      groups: [],
      consent: {
        dataProcessing: {
          acceptedAt: new Date(),
          textVersion: 'v1',
          source: 'staff',
        },
      },
    });
    await bookings.create({
      businessId: s.businessId,
      sessionId: s._id,
      contactId: c._id,
      activityId: s.activityId,
      sessionStartAt: s.startAt,
      source: 'public',
      accessTokenHash: new Types.ObjectId().toString(),
      payment: { status: 'pending', amountPaid: 0 },
    });
  }

  beforeAll(async () => {
    t = await createTestApp();
    sessions = t.app.get(getModelToken('Session'));
    bookings = t.app.get(getModelToken('Booking'));
    contacts = t.app.get(getModelToken('Contact'));
    const res = await t
      .http()
      .post(`${API}/auth/signup`)
      .send({
        businessName: 'Estudio Horarios',
        timezone: TZ,
        ownerName: 'Ana Dueña',
        email: 'ana@horarios.test',
        password: 'barro-y-torno-2027',
      })
      .expect(201);
    owner = res.body.accessToken;
    ownerId = res.body.user.id;
  }, 120_000);

  afterAll(() => t?.close());

  it('crea una serie por cada hora distinta', async () => {
    const id = await activity('Torno inicial');
    const res = await plan(id, {
      slots: [
        { weekday: 1, startTime: '10:00' },
        { weekday: 3, startTime: '10:00' },
        { weekday: 6, startTime: '18:00' },
      ],
      tutorId: ownerId,
    });
    expect(res.schedules).toHaveLength(2);
    const [ten, six] = res.schedules;
    expect(ten).toMatchObject({
      startTime: '10:00',
      weekdays: [1, 3],
      tutorId: ownerId,
      capacity: 6,
      durationMin: 120,
      endsOn: null,
    });
    expect(six).toMatchObject({ startTime: '18:00', weekdays: [6] });
    expect(res.affectedSessions).toBeGreaterThan(0);
    // Tres días por semana durante las semanas generadas.
    const all = await future(id);
    expect(all.length).toBeGreaterThanOrEqual(res.affectedSessions - 3);
  });

  it('cambia días, frecuencia y fin; quita la hora que sobra', async () => {
    const id = await activity('Modelado');
    const first = await plan(id, {
      slots: [
        { weekday: 2, startTime: '18:30' },
        { weekday: 4, startTime: '20:00' },
      ],
    });
    const [keep, drop] = first.schedules;
    const endsOn = DateTime.fromISO(today).plus({ weeks: 6 }).toISODate()!;

    // Una reserva en la serie que se quita: se cancela con crédito.
    const toDrop = (await future(id)).find(
      (s) => s.scheduleId?.toString() === drop.id,
    )!;
    await book(toDrop._id, 'Bruno Lima');

    const res = await plan(id, {
      slots: [
        { weekday: 2, startTime: '18:30' },
        { weekday: 5, startTime: '18:30' },
      ],
      intervalWeeks: 2,
      endsOn,
    });
    expect(res.schedules).toHaveLength(1);
    expect(res.schedules[0]).toMatchObject({
      id: keep.id,
      weekdays: [2, 5],
      intervalWeeks: 2,
      endsOn,
    });
    expect(res.cancelledBookings).toBe(1);

    const left = await future(id);
    expect(left.every((s) => s.scheduleId?.toString() === keep.id)).toBe(true);
    expect(
      left.every((s) => s.occurrenceDate && s.occurrenceDate <= endsOn),
    ).toBe(true);
    const dropped = await sessions
      .findById(toDrop._id)
      .setOptions({ skipTenant: true })
      .lean();
    expect(dropped?.status).toBe('cancelled');
  });

  it('aplica duración y cupo de la actividad y no baja el cupo bajo las reservas', async () => {
    const id = await activity('Esmaltado');
    await plan(id, { slots: [{ weekday: 2, startTime: '19:00' }] });
    const [s] = await future(id);
    await book(s._id, 'Carla Mora');
    await book(s._id, 'Diego Ruiz');

    await t
      .http()
      .patch(`${API}/activities/${id}`)
      .set(auth())
      .send({ defaultCapacity: 1 })
      .expect(200);
    const err = await plan(
      id,
      { slots: [{ weekday: 2, startTime: '19:00' }] },
      409,
    );
    expect(err.error?.code).toBe('CAPACITY_BELOW_BOOKED');

    await t
      .http()
      .patch(`${API}/activities/${id}`)
      .set(auth())
      .send({ defaultCapacity: 8, durationMin: 90 })
      .expect(200);
    const res = await plan(id, { slots: [{ weekday: 2, startTime: '19:00' }] });
    expect(res.schedules[0]).toMatchObject({ capacity: 8, durationMin: 90 });
    const after = await future(id);
    expect(after.every((x) => x.capacity === 8)).toBe(true);
    expect(
      after.every(
        (x) => x.endAt.getTime() - x.startAt.getTime() === 90 * 60_000,
      ),
    ).toBe(true);
  });

  it('el resumen trae series, responsable y personas con reservas próximas', async () => {
    const id = await activity('Práctica abierta');
    await plan(id, {
      slots: [{ weekday: 6, startTime: '10:00' }],
      tutorId: ownerId,
    });
    const [a, b] = await future(id);
    await book(a._id, 'Eva Sosa');
    await book(b._id, 'Ana Paz');

    const res = await t
      .http()
      .get(`${API}/activities/overview`)
      .set(auth())
      .expect(200);
    const item = res.body.items.find(
      (x: { activity: { id: string } }) => x.activity.id === id,
    );
    expect(item.schedules).toHaveLength(1);
    expect(item.schedules[0]).toMatchObject({
      weekdays: [6],
      tutorName: 'Ana Dueña',
    });
    expect(item.people.map((p: { name: string }) => p.name)).toEqual([
      'Ana Paz',
      'Eva Sosa',
    ]);
  });

  it('sin horarios termina las series; archivar también', async () => {
    const id = await activity('Taller suelto');
    await plan(id, { slots: [{ weekday: 1, startTime: '09:00' }] });
    const res = await plan(id, { slots: [] });
    expect(res.schedules).toEqual([]);
    expect(await future(id)).toHaveLength(0);

    const other = await activity('Para archivar');
    await plan(other, { slots: [{ weekday: 3, startTime: '09:00' }] });
    await t
      .http()
      .patch(`${API}/activities/${other}`)
      .set(auth())
      .send({ active: false })
      .expect(200);
    expect(await future(other)).toHaveLength(0);
    const err = await plan(other, { slots: [] }, 409);
    expect(err.error?.code).toBe('INVALID_STATE');
  });

  it('rechaza horarios repetidos y fechas de fin pasadas', async () => {
    const id = await activity('Validaciones');
    await plan(
      id,
      {
        slots: [
          { weekday: 1, startTime: '10:00' },
          { weekday: 1, startTime: '10:00' },
        ],
      },
      400,
    );
    await plan(
      id,
      {
        slots: [{ weekday: 1, startTime: '10:00' }],
        endsOn: DateTime.fromISO(today).minus({ days: 1 }).toISODate(),
      },
      400,
    );
  });
});
