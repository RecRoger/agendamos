import { Global, type INestApplication, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { EmailJob } from '../../src/mail/queues.js';

/** Doble del MailService: guarda los emails en memoria, sin Redis. */
export class FakeMail {
  sent: EmailJob[] = [];
  async send(email: EmailJob): Promise<void> {
    this.sent.push(email);
  }
  /** Último link `/{path}/{token}` enviado a `to`. */
  lastToken(to: string, path: string): string {
    const email = [...this.sent].reverse().find((e) => e.to === to);
    const match = email?.text.match(new RegExp(`/${path}/([\\w-]+)`));
    if (!match) throw new Error(`No hay link /${path}/ para ${to}`);
    return match[1];
  }
}

export interface TestApp {
  app: INestApplication<App>;
  mail: FakeMail;
  http: () => ReturnType<typeof request>;
  close: () => Promise<void>;
}

/**
 * Levanta la API completa contra un replica set en memoria (transacciones
 * reales). El envío de emails se reemplaza por FakeMail: no necesita Redis.
 */
export async function createTestApp(): Promise<TestApp> {
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  Object.assign(process.env, {
    NODE_ENV: 'test',
    MONGODB_URI: replSet.getUri('agendamos-test'),
    REDIS_URL: 'redis://localhost:6379',
    JWT_ACCESS_SECRET: 'test-access-secret-0123456789abcdef',
    JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789abcdef',
    WEB_ORIGIN: 'http://localhost:4200',
  });

  // Import dinámico: la config valida el entorno al importarse.
  const { AppModule } = await import('../../src/app.module.js');
  const { configureApp } = await import('../../src/app.setup.js');
  const { MailModule } = await import('../../src/mail/mail.module.js');
  const { MailService } = await import('../../src/mail/mail.service.js');

  const mail = new FakeMail();

  @Global()
  @Module({
    providers: [{ provide: MailService, useValue: mail }],
    exports: [MailService],
  })
  class FakeMailModule {}

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideModule(MailModule)
    .useModule(FakeMailModule)
    .compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();

  return {
    app,
    mail,
    http: () => request(app.getHttpServer()),
    close: async () => {
      await app.close();
      await replSet.stop();
    },
  };
}

/** Cookie de refresh de una respuesta, lista para mandar en `Cookie`. */
export function refreshCookie(res: {
  headers: Record<string, unknown>;
}): string {
  const cookies = res.headers['set-cookie'] as string[] | undefined;
  const cookie = cookies?.find((c) => c.startsWith('refresh_token='));
  if (!cookie) throw new Error('La respuesta no trae refresh_token');
  return cookie.split(';')[0];
}
