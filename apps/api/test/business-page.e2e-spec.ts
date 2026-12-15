import sharp from 'sharp';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const TZ = 'America/Argentina/Buenos_Aires';
const API = '/api/v1';

interface Img {
  id: string;
  url: string;
  width: number;
  height: number;
}

const png = (width: number, height: number) =>
  sharp({
    create: { width, height, channels: 3, background: '#c08060' },
  })
    .png()
    .toBuffer();

const page = (over: Record<string, unknown> = {}) => ({
  name: 'Estudio Página',
  subtitle: '',
  bio: '',
  logoId: null,
  heroId: null,
  gallery: [],
  galleryLayout: 'collage',
  contact: { email: '', instagram: '', whatsapp: '' },
  ...over,
});

describe('Página pública del negocio (e2e)', () => {
  let t: TestApp;
  let owner: string;
  let other: string;
  let slug: string;

  const auth = (token = owner) => ({ Authorization: `Bearer ${token}` });

  async function signup(name: string, email: string) {
    const res = await t
      .http()
      .post(`${API}/auth/signup`)
      .send({
        businessName: name,
        timezone: TZ,
        ownerName: 'Ana Dueña',
        email,
        password: 'barro-y-torno-2027',
      })
      .expect(201);
    return res.body as { accessToken: string; business: { slug: string } };
  }

  async function upload(
    kind: string,
    file: Buffer,
    token = owner,
    status = 201,
  ) {
    const res = await t
      .http()
      .post(`${API}/business/images`)
      .set(auth(token))
      .field('kind', kind)
      .attach('file', file, 'foto.png')
      .expect(status);
    return res.body as Img & { error?: { code: string } };
  }

  const save = (body: Record<string, unknown>, status = 200) =>
    t
      .http()
      .put(`${API}/business/page`)
      .set(auth())
      .send(page(body))
      .expect(status);

  beforeAll(async () => {
    t = await createTestApp();
    const a = await signup('Estudio Página', 'ana@pagina.test');
    owner = a.accessToken;
    slug = a.business.slug;
    other = (await signup('Otro Estudio', 'ana@otro.test')).accessToken;
  }, 120_000);

  afterAll(() => t?.close());

  it('achica cada foto según su tipo y la sirve como WebP', async () => {
    const hero = await upload('hero', await png(3000, 1000));
    expect(hero).toMatchObject({ width: 2000, height: 667 });
    expect(hero.url).toBe(`${API}/public/businesses/${slug}/images/${hero.id}`);

    const logo = await upload('logo', await png(1000, 800));
    expect(logo).toMatchObject({ width: 512, height: 410 });

    const small = await upload('gallery', await png(300, 200));
    expect(small).toMatchObject({ width: 300, height: 200 });

    const res = await t.http().get(hero.url).expect(200);
    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['cache-control']).toContain('immutable');
    const meta = await sharp(res.body as Buffer).metadata();
    expect(meta).toMatchObject({ format: 'webp', width: 2000 });
  });

  it('gira según la orientación y quita los metadatos', async () => {
    const jpg = await sharp({
      create: { width: 400, height: 200, channels: 3, background: '#fff' },
    })
      .jpeg()
      .withMetadata({ orientation: 6, exif: { IFD0: { Artist: 'Ana' } } })
      .toBuffer();
    const img = await upload('gallery', jpg);
    expect(img).toMatchObject({ width: 200, height: 400 });
    const res = await t.http().get(img.url).expect(200);
    const meta = await sharp(res.body as Buffer).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });

  it('rechaza archivos que no son fotos, sin archivo o muy pesados', async () => {
    const bad = await upload('logo', Buffer.from('hola'), owner, 400);
    expect(bad.error?.code).toBe('VALIDATION_ERROR');

    await t
      .http()
      .post(`${API}/business/images`)
      .set(auth())
      .field('kind', 'logo')
      .expect(400);

    await upload('icono', await png(10, 10), owner, 400);

    const big = await upload(
      'logo',
      Buffer.alloc(11 * 1024 * 1024),
      owner,
      413,
    );
    expect(big.error?.code).toBe('FILE_TOO_LARGE');
  });

  it('guarda la página, normaliza los contactos y la publica', async () => {
    const logo = await upload('logo', await png(600, 600));
    const hero = await upload('hero', await png(2400, 1200));
    const g1 = await upload('gallery', await png(800, 600));
    const g2 = await upload('gallery', await png(600, 800));

    const res = await save({
      subtitle: '  Cerámica en Buenos Aires ',
      bio: 'Grupos chicos.',
      logoId: logo.id,
      heroId: hero.id,
      gallery: [g2.id, g1.id],
      galleryLayout: 'carousel',
      contact: {
        email: 'Hola@Pagina.test',
        instagram: '@estudio.pagina',
        whatsapp: '+54 9 11 1234-5678',
      },
    });
    expect(res.body).toMatchObject({
      name: 'Estudio Página',
      slug,
      subtitle: 'Cerámica en Buenos Aires',
      logo: { id: logo.id },
      hero: { id: hero.id },
      gallery: [{ id: g2.id }, { id: g1.id }],
      galleryLayout: 'carousel',
      contact: {
        email: 'hola@pagina.test',
        instagram: 'https://instagram.com/estudio.pagina',
        whatsapp: 'https://wa.me/5491112345678',
      },
    });

    const got = await t
      .http()
      .get(`${API}/business/page`)
      .set(auth())
      .expect(200);
    expect(got.body).toEqual(res.body);

    const pub = await t
      .http()
      .get(`${API}/public/businesses/${slug}`)
      .expect(200);
    expect(pub.body).toMatchObject({
      name: 'Estudio Página',
      contact: res.body.contact,
      page: {
        subtitle: 'Cerámica en Buenos Aires',
        bio: 'Grupos chicos.',
        gallery: [{ id: g2.id }, { id: g1.id }],
      },
      team: [{ name: 'Ana Dueña' }],
    });
    expect(pub.body.contact.phone).toBeUndefined();
  });

  it('borra las fotos que dejan de usarse', async () => {
    const before = await t.http().get(`${API}/business/page`).set(auth());
    const oldLogo = before.body.logo as Img;
    const newLogo = await upload('logo', await png(500, 500));

    await save({
      subtitle: before.body.subtitle,
      logoId: newLogo.id,
      contact: { ...before.body.contact, instagram: '', whatsapp: '' },
    });
    await t.http().get(oldLogo.url).expect(404);
    await t.http().get(before.body.hero.url).expect(404);
    await t.http().get(before.body.gallery[0].url).expect(404);
    await t.http().get(newLogo.url).expect(200);

    const pub = await t.http().get(`${API}/public/businesses/${slug}`);
    expect(pub.body.page).toMatchObject({
      logo: { id: newLogo.id },
      hero: null,
      gallery: [],
      bio: '',
    });
    expect(pub.body.contact).toMatchObject({ instagram: '', whatsapp: '' });
  });

  it('solo acepta fotos propias y del tipo correcto', async () => {
    const hero = await upload('hero', await png(1600, 900));
    const res = await save({ logoId: hero.id }, 400);
    expect(res.body.error.details.fields[0].path).toBe('logoId');

    const ajena = await upload('gallery', await png(100, 100), other);
    const res2 = await save({ gallery: [ajena.id] }, 400);
    expect(res2.body.error.details.fields[0].path).toBe('gallery.0');
    await t
      .http()
      .get(`${API}/public/businesses/${slug}/images/${ajena.id}`)
      .expect(404);

    await save(
      { contact: { email: '', instagram: 'no es link', whatsapp: '' } },
      400,
    );
    await save({ gallery: [hero.id, hero.id] }, 400);
    await save({ subtitle: 'x'.repeat(91) }, 400);
  });

  it('lista las actividades activas con sus horarios abiertos', async () => {
    const create = async (name: string) =>
      (
        await t
          .http()
          .post(`${API}/activities`)
          .set(auth())
          .send({
            name,
            description: `Sobre ${name}`,
            durationMin: 120,
            defaultCapacity: 6,
          })
          .expect(201)
      ).body.id as string;
    const torno = await create('Torno');
    const viejo = await create('Viejo');
    await t
      .http()
      .put(`${API}/activities/${torno}/plan`)
      .set(auth())
      .send({
        slots: [
          { weekday: 3, startTime: '10:00' },
          { weekday: 1, startTime: '10:00' },
        ],
        intervalWeeks: 2,
        endsOn: null,
        tutorId: null,
      })
      .expect(200);
    await t
      .http()
      .patch(`${API}/activities/${viejo}`)
      .set(auth())
      .send({ active: false })
      .expect(200);

    const res = await t
      .http()
      .get(`${API}/public/businesses/${slug}/activities`)
      .expect(200);
    expect(res.body.items).toEqual([
      {
        id: torno,
        name: 'Torno',
        description: 'Sobre Torno',
        durationMin: 120,
        defaultCapacity: 6,
        schedules: [
          {
            weekdays: [1, 3],
            startTime: '10:00',
            durationMin: 120,
            intervalWeeks: 2,
          },
        ],
      },
    ]);

    await t.http().get(`${API}/public/businesses/no-existe`).expect(404);
    await t
      .http()
      .get(`${API}/public/businesses/no-existe/activities`)
      .expect(404);
  });

  it('solo el dueño edita la página', async () => {
    await t.http().get(`${API}/business/page`).expect(401);
  });
});
