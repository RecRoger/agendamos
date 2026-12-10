import { createTestApp, type TestApp } from './helpers/test-app.js';

describe('Documentación Swagger (e2e)', () => {
  let t: TestApp;
  let doc: {
    paths: Record<
      string,
      Record<string, { security?: unknown[]; requestBody?: unknown }>
    >;
    components: { schemas: Record<string, { $id?: string }> };
  };

  beforeAll(async () => {
    t = await createTestApp();
    doc = (await t.http().get('/api/docs/openapi.json').expect(200)).body;
  }, 120_000);

  afterAll(() => t?.close());

  it('sirve la UI', async () => {
    const res = await t.http().get('/api/docs').redirects(1).expect(200);
    expect(res.text).toContain('swagger');
  });

  it('documenta todas las rutas con el prefijo /api/v1', () => {
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/health',
        '/api/v1/auth/signup',
        '/api/v1/auth/login',
        '/api/v1/auth/refresh',
        '/api/v1/auth/invitations/{token}/accept',
        '/api/v1/me',
        '/api/v1/business',
        '/api/v1/users',
        '/api/v1/users/{id}',
      ]),
    );
  });

  it('incluye los modelos de entrada y salida generados desde Zod', () => {
    expect(Object.keys(doc.components.schemas)).toEqual(
      expect.arrayContaining([
        'ApiError',
        'User',
        'Business',
        'AuthResponse',
        'SignupBody',
        'BusinessPatch',
        'InviteBody',
      ]),
    );
    for (const schema of Object.values(doc.components.schemas)) {
      expect(schema.$id).toBeUndefined();
    }
  });

  it('las rutas protegidas piden Bearer y las públicas no', () => {
    expect(doc.paths['/api/v1/users'].get.security).toEqual([{ bearer: [] }]);
    expect(doc.paths['/api/v1/auth/login'].post.security).toBeUndefined();
    expect(doc.paths['/api/v1/auth/signup'].post.requestBody).toMatchObject({
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/SignupBody' },
        },
      },
    });
  });
});
