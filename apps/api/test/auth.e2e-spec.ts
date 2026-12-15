import {
  createTestApp,
  refreshCookie,
  type TestApp,
} from './helpers/test-app.js';

const PASSWORD = 'barro-y-torno-2027';

describe('Negocio, equipo y autenticación (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  }, 120_000);

  afterAll(() => t?.close());

  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function signup(businessName: string, email: string) {
    const res = await t
      .http()
      .post('/api/v1/auth/signup')
      .send({
        businessName,
        timezone: 'America/Argentina/Buenos_Aires',
        ownerName: 'Ana Dueña',
        email,
        password: PASSWORD,
      })
      .expect(201);
    return res;
  }

  // Sin async: devuelve el pedido de supertest para poder encadenar `.expect()`.
  function login(email: string, password = PASSWORD) {
    return t.http().post('/api/v1/auth/login').send({ email, password });
  }

  describe('signup', () => {
    it('crea negocio, dueño/a y sesión', async () => {
      const res = await signup('Taller Cerámica Ñandú', 'Ana@Ceramica.test');
      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.user).toMatchObject({
        email: 'ana@ceramica.test',
        role: 'owner',
        status: 'active',
      });
      expect(res.body.user).not.toHaveProperty('passwordHash');
      expect(res.body.business).toMatchObject({
        name: 'Taller Cerámica Ñandú',
        slug: 'taller-ceramica-nandu',
        timezone: 'America/Argentina/Buenos_Aires',
        rules: { cancelHoursBefore: 24, recoveryDays: 30, weeksAhead: 8 },
        plan: { code: 'trial' },
      });
      expect(refreshCookie(res)).toMatch(/^refresh_token=/);
      expect(res.headers['set-cookie']?.[0]).toMatch(/HttpOnly/i);

      const me = await t
        .http()
        .get('/api/v1/me')
        .set(bearer(res.body.accessToken))
        .expect(200);
      expect(me.body.business.slug).toBe('taller-ceramica-nandu');
    });

    it('genera otro slug si el nombre ya existe', async () => {
      const res = await signup('Taller Cerámica Ñandú', 'otra@ceramica.test');
      expect(res.body.business.slug).toMatch(
        /^taller-ceramica-nandu-[a-f0-9]{4}$/,
      );
    });

    it('rechaza un email ya registrado', async () => {
      const res = await t
        .http()
        .post('/api/v1/auth/signup')
        .send({
          businessName: 'Otro',
          timezone: 'America/Argentina/Buenos_Aires',
          ownerName: 'Ana',
          email: 'ana@ceramica.test',
          password: PASSWORD,
        })
        .expect(409);
      expect(res.body.error.code).toBe('EMAIL_TAKEN');
    });

    it('valida los datos con el formato de error común', async () => {
      const res = await t
        .http()
        .post('/api/v1/auth/signup')
        .send({
          businessName: 'X',
          timezone: 'Marte/Olympus',
          email: 'no',
          password: 'corta',
        })
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      const paths = res.body.error.details.fields.map(
        (f: { path: string }) => f.path,
      );
      expect(paths).toEqual(
        expect.arrayContaining([
          'businessName',
          'timezone',
          'ownerName',
          'email',
          'password',
        ]),
      );
    });

    it('rechaza campos desconocidos (el businessId nunca viene del body)', async () => {
      const res = await t
        .http()
        .post('/api/v1/auth/signup')
        .send({
          businessName: 'Taller',
          timezone: 'America/Argentina/Buenos_Aires',
          ownerName: 'Ana',
          email: 'nuevo@test.test',
          password: PASSWORD,
          businessId: '000000000000000000000000',
        })
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('login, refresh y logout', () => {
    it('entra con email en cualquier mayúscula', async () => {
      const res = await login('ANA@ceramica.test').expect(200);
      expect(res.body.user.email).toBe('ana@ceramica.test');
    });

    it('no revela si el email existe', async () => {
      const wrongPass = await login(
        'ana@ceramica.test',
        'otra-contraseña',
      ).expect(401);
      const noUser = await login('nadie@ceramica.test').expect(401);
      expect(wrongPass.body).toEqual(noUser.body);
      expect(noUser.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    it('renueva el access token con la cookie', async () => {
      const res = await login('ana@ceramica.test').expect(200);
      const refreshed = await t
        .http()
        .post('/api/v1/auth/refresh')
        .set('Cookie', refreshCookie(res))
        .expect(200);
      expect(refreshed.body.accessToken).toEqual(expect.any(String));
      expect(refreshCookie(refreshed)).toMatch(/^refresh_token=/);
      await t
        .http()
        .get('/api/v1/me')
        .set(bearer(refreshed.body.accessToken))
        .expect(200);
    });

    it('sin cookie o con una cookie falsa responde 401', async () => {
      await t.http().post('/api/v1/auth/refresh').expect(401);
      await t
        .http()
        .post('/api/v1/auth/refresh')
        .set('Cookie', 'refresh_token=falso')
        .expect(401);
    });

    it('logout borra la cookie', async () => {
      const res = await t.http().post('/api/v1/auth/logout').expect(204);
      expect(res.headers['set-cookie']?.[0]).toMatch(/refresh_token=;/);
    });
  });

  describe('equipo e invitaciones', () => {
    let ownerToken: string;
    let tutorId: string;

    beforeAll(async () => {
      ownerToken = (await login('ana@ceramica.test')).body.accessToken;
    });

    it('el dueño invita un tutor y le llega el link', async () => {
      const res = await t
        .http()
        .post('/api/v1/users/invitations')
        .set(bearer(ownerToken))
        .send({ email: 'beto@ceramica.test', name: 'Beto', role: 'tutor' })
        .expect(201);
      expect(res.body).toMatchObject({ role: 'tutor', status: 'invited' });
      tutorId = res.body.id;
      expect(t.mail.sent.at(-1)).toMatchObject({
        to: 'beto@ceramica.test',
        subject: expect.stringContaining('Taller Cerámica Ñandú'),
      });
    });

    it('un invitado no puede entrar antes de aceptar', async () => {
      await login('beto@ceramica.test').expect(401);
    });

    it('reenviar invalida el link anterior', async () => {
      const oldToken = t.mail.lastToken('beto@ceramica.test', 'invitacion');
      await t
        .http()
        .post(`/api/v1/users/${tutorId}/invitations/resend`)
        .set(bearer(ownerToken))
        .expect(200);
      const newToken = t.mail.lastToken('beto@ceramica.test', 'invitacion');
      expect(newToken).not.toBe(oldToken);
      await t.http().get(`/api/v1/auth/invitations/${oldToken}`).expect(404);
    });

    it('el tutor ve la invitación, la acepta y entra', async () => {
      const token = t.mail.lastToken('beto@ceramica.test', 'invitacion');
      const info = await t
        .http()
        .get(`/api/v1/auth/invitations/${token}`)
        .expect(200);
      expect(info.body).toEqual({
        email: 'beto@ceramica.test',
        name: 'Beto',
        businessName: 'Taller Cerámica Ñandú',
        role: 'tutor',
      });

      const accepted = await t
        .http()
        .post(`/api/v1/auth/invitations/${token}/accept`)
        .send({ name: 'Beto Tutor', password: PASSWORD })
        .expect(200);
      expect(accepted.body.user).toMatchObject({
        name: 'Beto Tutor',
        status: 'active',
      });

      // El link es de un solo uso.
      await t
        .http()
        .post(`/api/v1/auth/invitations/${token}/accept`)
        .send({ name: 'Beto', password: PASSWORD })
        .expect(404);
      await login('beto@ceramica.test').expect(200);
    });

    it('el tutor no puede gestionar el equipo ni el negocio', async () => {
      const tutorToken = (await login('beto@ceramica.test')).body.accessToken;
      const res = await t
        .http()
        .get('/api/v1/users')
        .set(bearer(tutorToken))
        .expect(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
      await t
        .http()
        .patch('/api/v1/business')
        .set(bearer(tutorToken))
        .send({})
        .expect(403);
      await t.http().get('/api/v1/me').set(bearer(tutorToken)).expect(200);
    });

    it('deshabilitar a alguien corta su sesión al instante', async () => {
      const tutorToken = (await login('beto@ceramica.test')).body.accessToken;
      await t
        .http()
        .patch(`/api/v1/users/${tutorId}`)
        .set(bearer(ownerToken))
        .send({ status: 'disabled' })
        .expect(200);
      await t.http().get('/api/v1/me').set(bearer(tutorToken)).expect(401);
      await login('beto@ceramica.test').expect(401);
    });

    it('no deja al negocio sin dueño activo', async () => {
      const me = await t
        .http()
        .get('/api/v1/me')
        .set(bearer(ownerToken))
        .expect(200);
      const res = await t
        .http()
        .patch(`/api/v1/users/${me.body.user.id}`)
        .set(bearer(ownerToken))
        .send({ role: 'tutor' })
        .expect(409);
      expect(res.body.error.code).toBe('LAST_OWNER');
    });

    it('lista el equipo sin datos sensibles', async () => {
      const res = await t
        .http()
        .get('/api/v1/users')
        .set(bearer(ownerToken))
        .expect(200);
      expect(res.body.items).toHaveLength(2);
      for (const u of res.body.items) {
        expect(Object.keys(u)).not.toEqual(
          expect.arrayContaining([
            'passwordHash',
            'inviteTokenHash',
            'tokenVersion',
          ]),
        );
      }
    });
  });

  describe('aislamiento entre negocios', () => {
    it('un dueño no ve ni modifica usuarios de otro negocio', async () => {
      const a = (await login('ana@ceramica.test')).body.accessToken;
      const b = (await login('otra@ceramica.test')).body.accessToken;

      const usersA = await t
        .http()
        .get('/api/v1/users')
        .set(bearer(a))
        .expect(200);
      const usersB = await t
        .http()
        .get('/api/v1/users')
        .set(bearer(b))
        .expect(200);
      expect(usersB.body.items).toHaveLength(1);
      expect(usersB.body.items[0].email).toBe('otra@ceramica.test');

      const idFromA = usersA.body.items[0].id;
      const res = await t
        .http()
        .patch(`/api/v1/users/${idFromA}`)
        .set(bearer(b))
        .send({ name: 'Intruso' })
        .expect(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });

  describe('ajustes del negocio', () => {
    it('actualiza reglas parciales sin pisar las demás', async () => {
      const token = (await login('ana@ceramica.test')).body.accessToken;
      const res = await t
        .http()
        .patch('/api/v1/business')
        .set(bearer(token))
        .send({ rules: { recoveryDays: 15 }, vocabulary: { tutor: 'docente' } })
        .expect(200);
      expect(res.body.rules).toEqual({
        cancelHoursBefore: 24,
        recoveryDays: 15,
        weeksAhead: 8,
        bookingCloseHoursBefore: 0,
      });
      expect(res.body.vocabulary).toMatchObject({
        tutor: 'docente',
        student: 'alumno',
      });
    });

    it('rechaza un slug que ya usa otro negocio', async () => {
      const token = (await login('otra@ceramica.test')).body.accessToken;
      const res = await t
        .http()
        .patch('/api/v1/business')
        .set(bearer(token))
        .send({ slug: 'taller-ceramica-nandu' })
        .expect(409);
      expect(res.body.error.code).toBe('SLUG_TAKEN');
    });
  });

  describe('olvidé mi contraseña', () => {
    it('responde igual exista o no el email', async () => {
      const before = t.mail.sent.length;
      await t
        .http()
        .post('/api/v1/auth/password/forgot')
        .send({ email: 'nadie@ceramica.test' })
        .expect(204);
      expect(t.mail.sent.length).toBe(before);
      await t
        .http()
        .post('/api/v1/auth/password/forgot')
        .send({ email: 'ana@ceramica.test' })
        .expect(204);
      expect(t.mail.sent.length).toBe(before + 1);
    });

    it('restablecer cambia la contraseña y corta las sesiones abiertas', async () => {
      const oldSession = await login('ana@ceramica.test').expect(200);
      const token = t.mail.lastToken('ana@ceramica.test', 'restablecer');
      const newPassword = 'nueva-contraseña-segura';

      await t
        .http()
        .post('/api/v1/auth/password/reset')
        .send({ token, password: newPassword })
        .expect(204);

      await t
        .http()
        .get('/api/v1/me')
        .set(bearer(oldSession.body.accessToken))
        .expect(401);
      await t
        .http()
        .post('/api/v1/auth/refresh')
        .set('Cookie', refreshCookie(oldSession))
        .expect(401);
      await login('ana@ceramica.test').expect(401);
      await login('ana@ceramica.test', newPassword).expect(200);

      // El link es de un solo uso.
      const reuse = await t
        .http()
        .post('/api/v1/auth/password/reset')
        .send({ token, password: 'otra-contraseña-mas' })
        .expect(404);
      expect(reuse.body.error.code).toBe('INVALID_TOKEN');
    });
  });
});
