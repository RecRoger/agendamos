import { DateTime } from 'luxon';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const TZ = 'America/Argentina/Buenos_Aires';
const API = '/api/v1';

describe('Agenda: actividades, series y sesiones (e2e)', () => {
  let t: TestApp;
  let owner: string;
  let other: string;
  let tutorId: string;
  let activityId: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  // Lunes de dentro de dos semanas, en la zona del negocio.
  const nextMonday = DateTime.now()
    .setZone(TZ)
    .startOf('week')
    .plus({ weeks: 2 });
  const monday = nextMonday.toISODate()!;

  async function signup(businessName: string, email: string) {
    const res = await t
      .http()
      .post(`${API}/auth/signup`)
      .send({
        businessName,
        timezone: TZ,
        ownerName: 'Ana Dueña',
        email,
        password: 'barro-y-torno-2027',
      })
      .expect(201);
    return res.body as { accessToken: string; user: { id: string } };
  }

  function sessionsBetween(token: string, from: DateTime, to: DateTime) {
    return t
      .http()
      .get(`${API}/sessions`)
      .query({ from: from.toUTC().toISO(), to: to.toUTC().toISO() })
      .set(auth(token));
  }

  beforeAll(async () => {
    t = await createTestApp();
    const a = await signup('Estudio Agenda', 'ana@agenda.test');
    owner = a.accessToken;
    tutorId = a.user.id;
    other = (await signup('Otro Negocio', 'beto@otro.test')).accessToken;
  }, 120_000);

  afterAll(() => t?.close());

  it('crea y lista actividades', async () => {
    const res = await t
      .http()
      .post(`${API}/activities`)
      .set(auth(owner))
      .send({ name: 'Torno inicial', durationMin: 120, defaultCapacity: 6 })
      .expect(201);
    activityId = res.body.id;
    expect(res.body).toMatchObject({ name: 'Torno inicial', active: true });

    const list = await t
      .http()
      .get(`${API}/activities`)
      .set(auth(owner))
      .expect(200);
    expect(list.body.items).toHaveLength(1);

    const otherList = await t
      .http()
      .get(`${API}/activities`)
      .set(auth(other))
      .expect(200);
    expect(otherList.body.items).toHaveLength(0);
  });

  it('crea una serie de lunes y miércoles con N sesiones', async () => {
    const res = await t
      .http()
      .post(`${API}/schedules`)
      .set(auth(owner))
      .send({
        activityId,
        tutorId,
        weekdays: [1, 3],
        startTime: '18:30',
        startsOn: monday,
        occurrences: 5,
      })
      .expect(201);
    expect(res.body.sessionsCreated).toBe(5);
    expect(res.body.schedule).toMatchObject({
      weekdays: [1, 3],
      intervalWeeks: 1,
      durationMin: 120,
      capacity: 6,
      published: true,
      // 5.ª sesión: lunes de la 3.ª semana
      endsOn: nextMonday.plus({ weeks: 2 }).toISODate(),
    });

    const list = await sessionsBetween(
      owner,
      nextMonday,
      nextMonday.plus({ weeks: 4 }),
    ).expect(200);
    expect(list.body.items).toHaveLength(5);
    const first = list.body.items[0];
    expect(first).toMatchObject({
      activity: { id: activityId, name: 'Torno inicial' },
      tutor: { id: tutorId, name: 'Ana Dueña' },
      capacity: 6,
      bookedCount: 0,
      status: 'scheduled',
      published: true,
    });
    expect(first.startAt).toBe(
      nextMonday.set({ hour: 18, minute: 30 }).toUTC().toISO(),
    );
    expect(Date.parse(first.endAt) - Date.parse(first.startAt)).toBe(
      120 * 60_000,
    );
  });

  it('cada 2 semanas, sin fin: genera hasta weeksAhead', async () => {
    const res = await t
      .http()
      .post(`${API}/schedules`)
      .set(auth(owner))
      .send({
        activityId,
        weekdays: [5],
        intervalWeeks: 2,
        startTime: '10:00',
        startsOn: monday,
        capacity: 4,
      })
      .expect(201);
    // Viernes cada 2 semanas desde la semana de inicio, hasta hoy + 8 semanas.
    const horizon = DateTime.now().setZone(TZ).plus({ weeks: 8 }).toISODate()!;
    let expected = 0;
    for (
      let f = nextMonday.plus({ days: 4 });
      f.toISODate()! <= horizon;
      f = f.plus({ weeks: 2 })
    ) {
      expected++;
    }
    expect(res.body.sessionsCreated).toBe(expected);
    expect(res.body.schedule.tutorId).toBeNull();
  });

  it('cierra y abre una serie a reservas', async () => {
    const created = await t
      .http()
      .post(`${API}/schedules`)
      .set(auth(owner))
      .send({
        activityId,
        weekdays: [6],
        startTime: '09:00',
        startsOn: monday,
        occurrences: 2,
        published: false,
      })
      .expect(201);
    const id = created.body.schedule.id;

    const res = await t
      .http()
      .patch(`${API}/schedules/${id}`)
      .set(auth(owner))
      .send({ published: true })
      .expect(200);
    expect(res.body.affectedSessions).toBe(2);
    expect(res.body.schedule.published).toBe(true);

    await t
      .http()
      .patch(`${API}/schedules/${id}`)
      .set(auth(other))
      .send({ published: false })
      .expect(404);
  });

  it('crea una sesión suelta y la cierra a reservas', async () => {
    const startAt = nextMonday
      .plus({ days: 6 })
      .set({ hour: 15, minute: 0 })
      .toUTC()
      .toISO();
    const res = await t
      .http()
      .post(`${API}/sessions`)
      .set(auth(owner))
      .send({ activityId, startAt, capacity: 10, note: 'Traer delantal' })
      .expect(201);
    expect(res.body).toMatchObject({
      scheduleId: null,
      tutor: null,
      capacity: 10,
      note: 'Traer delantal',
      published: true,
    });

    const patched = await t
      .http()
      .patch(`${API}/sessions/${res.body.id}`)
      .set(auth(owner))
      .send({ published: false })
      .expect(200);
    expect(patched.body.published).toBe(false);
  });

  it('valida datos y referencias de otro negocio', async () => {
    const otherActivity = await t
      .http()
      .post(`${API}/activities`)
      .set(auth(other))
      .send({ name: 'Yoga', durationMin: 60, defaultCapacity: 12 })
      .expect(201);

    const res = await t
      .http()
      .post(`${API}/schedules`)
      .set(auth(owner))
      .send({
        activityId: otherActivity.body.id,
        weekdays: [1],
        startTime: '18:00',
        startsOn: monday,
      })
      .expect(400);
    expect(res.body.error.details.fields[0].path).toBe('activityId');

    const both = await t
      .http()
      .post(`${API}/schedules`)
      .set(auth(owner))
      .send({
        activityId,
        weekdays: [1],
        startTime: '18:00',
        startsOn: monday,
        endsOn: monday,
        occurrences: 3,
      })
      .expect(400);
    expect(both.body.error.details.fields[0].path).toBe('occurrences');

    await t
      .http()
      .post(`${API}/sessions`)
      .set(auth(owner))
      .send({ activityId, startAt: '2020-01-01T10:00:00Z' })
      .expect(400);

    await sessionsBetween(
      owner,
      nextMonday,
      nextMonday.plus({ days: 90 }),
    ).expect(400);
  });

  it('aísla el calendario entre negocios', async () => {
    const res = await sessionsBetween(
      other,
      nextMonday,
      nextMonday.plus({ weeks: 8 }),
    ).expect(200);
    expect(res.body.items).toHaveLength(0);
  });
});
