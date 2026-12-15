import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { InvitationInfo } from '@agendamos/shared';
import type { Connection, Model } from 'mongoose';
import { DEFAULT_TEMPLATES } from '../business/default-templates.js';
import { slugify, slugWithSuffix } from '../business/slug.js';
import { randomToken, sha256 } from '../common/crypto.js';
import { AppError } from '../common/errors.js';
import { isDuplicateKey } from '../common/mongo-errors.js';
import type { Env } from '../config/env.js';
import {
  type Business,
  M,
  type Template,
  type User,
} from '../database/models.js';
import { passwordResetEmail } from '../mail/auth-emails.js';
import { MailService } from '../mail/mail.service.js';
import type {
  AcceptInvitationBody,
  LoginBody,
  ResetBody,
  SignupBody,
} from './auth.schemas.js';
import { burnPasswordCheck, hashPassword, verifyPassword } from './password.js';

const RESET_TTL_MS = 60 * 60 * 1000;
const TRIAL_DAYS = 30;

// Las búsquedas por email o por token no conocen el negocio todavía:
// son las únicas que usan `skipTenant` en este módulo.
const SYSTEM = { skipTenant: true } as const;

@Injectable()
export class AuthService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(M.Business) private readonly businesses: Model<Business>,
    @InjectModel(M.User) private readonly users: Model<User>,
    @InjectModel(M.Template) private readonly templates: Model<Template>,
    private readonly mail: MailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Crea negocio + dueño/a + plantillas de sistema en una transacción. */
  async signup(body: SignupBody): Promise<{ user: User; business: Business }> {
    if (await this.users.exists({ email: body.email }).setOptions(SYSTEM)) {
      throw emailTaken();
    }
    const passwordHash = await hashPassword(body.password);
    const slug = await this.availableSlug(slugify(body.businessName));

    try {
      return await this.connection.transaction(async (session) => {
        const [business] = await this.businesses.create(
          [
            {
              name: body.businessName,
              slug,
              timezone: body.timezone,
              plan: {
                code: 'trial',
                trialEndsAt: new Date(Date.now() + TRIAL_DAYS * 86_400_000),
              },
            },
          ],
          { session },
        );
        const [user] = await this.users.create(
          [
            {
              businessId: business._id,
              email: body.email,
              name: body.ownerName,
              role: 'owner',
              status: 'active',
              passwordHash,
            },
          ],
          { session },
        );
        await this.templates.insertMany(
          DEFAULT_TEMPLATES.map((t) => ({
            ...t,
            businessId: business._id,
            isSystem: true,
          })),
          { session },
        );
        return { user: user.toObject(), business: business.toObject() };
      });
    } catch (err) {
      if (isDuplicateKey(err, 'email')) throw emailTaken();
      if (isDuplicateKey(err, 'slug')) {
        throw new AppError(
          'SLUG_TAKEN',
          'Probá de nuevo: otro negocio tomó ese nombre recién',
        );
      }
      throw err;
    }
  }

  async login(body: LoginBody): Promise<User> {
    const user = await this.users
      .findOne({ email: body.email })
      .select('+passwordHash')
      .setOptions(SYSTEM)
      .lean();
    if (!user?.passwordHash) {
      await burnPasswordCheck(body.password);
      throw invalidCredentials();
    }
    const ok = await verifyPassword(user.passwordHash, body.password);
    if (!ok || user.status !== 'active') throw invalidCredentials();
    return user;
  }

  /** Usuario vigente para un refresh token (ya verificado). */
  async userForRefresh(sub: string, bid: string, tv: number): Promise<User> {
    const user = await this.users.findOne({ _id: sub, businessId: bid }).lean();
    if (!user || user.status !== 'active' || user.tokenVersion !== tv) {
      throw new AppError('UNAUTHENTICATED', 'Sesión vencida, volvé a ingresar');
    }
    return user;
  }

  /** Siempre responde igual, exista o no el email. */
  async forgotPassword(email: string): Promise<void> {
    const user = await this.users.findOne({ email }).setOptions(SYSTEM).lean();
    if (!user || user.status !== 'active') return;

    const token = randomToken();
    await this.users.updateOne(
      { _id: user._id, businessId: user.businessId },
      {
        resetTokenHash: sha256(token),
        resetExpiresAt: new Date(Date.now() + RESET_TTL_MS),
      },
    );
    await this.mail.send(
      passwordResetEmail({
        to: user.email,
        name: user.name,
        link: this.link('restablecer', token),
      }),
    );
  }

  /** Cambia la contraseña y corta todas las sesiones abiertas. */
  async resetPassword(body: ResetBody): Promise<void> {
    const passwordHash = await hashPassword(body.password);
    const result = await this.users
      .updateOne(
        {
          resetTokenHash: sha256(body.token),
          resetExpiresAt: { $gt: new Date() },
          status: 'active',
        },
        {
          $set: { passwordHash },
          $unset: { resetTokenHash: 1, resetExpiresAt: 1 },
          $inc: { tokenVersion: 1 },
        },
      )
      .setOptions(SYSTEM);
    if (result.modifiedCount === 0) throw invalidToken();
  }

  async getInvitation(token: string): Promise<InvitationInfo> {
    const user = await this.findInvited(token);
    const business = await this.businesses.findById(user.businessId).lean();
    return {
      email: user.email,
      name: user.name,
      businessName: business?.name ?? '',
      role: user.role,
    };
  }

  async acceptInvitation(
    token: string,
    body: AcceptInvitationBody,
  ): Promise<User> {
    const invited = await this.findInvited(token);
    const passwordHash = await hashPassword(body.password);
    const user = await this.users
      .findOneAndUpdate(
        // Repite las condiciones: si dos pedidos llegan juntos, solo uno gana.
        { _id: invited._id, businessId: invited.businessId, status: 'invited' },
        {
          $set: { name: body.name, passwordHash, status: 'active' },
          $unset: { inviteTokenHash: 1, inviteExpiresAt: 1 },
        },
        { returnDocument: 'after' },
      )
      .lean();
    if (!user) throw invalidToken();
    return user;
  }

  async userForMe(ctx: {
    userId: User['_id'];
    businessId: User['businessId'];
  }): Promise<User> {
    const user = await this.users
      .findOne({ _id: ctx.userId, businessId: ctx.businessId })
      .lean();
    if (!user) throw new AppError('UNAUTHENTICATED', 'Sesión inválida');
    return user;
  }

  async getBusiness(businessId: User['businessId']): Promise<Business> {
    const business = await this.businesses.findById(businessId).lean();
    if (!business) throw new AppError('UNAUTHENTICATED', 'Sesión inválida');
    return business;
  }

  private async findInvited(token: string): Promise<User> {
    const user = await this.users
      .findOne({
        inviteTokenHash: sha256(token),
        inviteExpiresAt: { $gt: new Date() },
        status: 'invited',
      })
      .setOptions(SYSTEM)
      .lean();
    if (!user) throw invalidToken();
    return user;
  }

  private async availableSlug(base: string): Promise<string> {
    let slug = base;
    for (let i = 0; i < 5 && (await this.businesses.exists({ slug })); i++) {
      slug = slugWithSuffix(base);
    }
    return slug;
  }

  private link(path: string, token: string): string {
    return `${this.config.get('WEB_ORIGIN', { infer: true })}/${path}/${token}`;
  }
}

const emailTaken = () =>
  new AppError('EMAIL_TAKEN', 'Ese email ya está registrado');
const invalidCredentials = () =>
  new AppError('INVALID_CREDENTIALS', 'Email o contraseña incorrectos');
const invalidToken = () =>
  new AppError('INVALID_TOKEN', 'El link no es válido o ya venció');
