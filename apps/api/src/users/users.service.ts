import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import type { UserRole } from '@agendamos/shared';
import type { Model, Types } from 'mongoose';
import type { AuthContext } from '../auth/auth.types.js';
import { randomToken, sha256 } from '../common/crypto.js';
import { AppError, notFound } from '../common/errors.js';
import { isDuplicateKey } from '../common/mongo-errors.js';
import type { Env } from '../config/env.js';
import { type Business, M, type User } from '../database/models.js';
import { invitationEmail } from '../mail/auth-emails.js';
import { MailService } from '../mail/mail.service.js';

const INVITE_TTL_MS = 48 * 60 * 60 * 1000;

export interface InviteInput {
  email: string;
  name: string;
  role: UserRole;
}

export interface UserPatch {
  name?: string;
  phone?: string;
  role?: UserRole;
  status?: 'active' | 'disabled';
}

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(M.User) private readonly users: Model<User>,
    @InjectModel(M.Business) private readonly businesses: Model<Business>,
    private readonly mail: MailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  list(ctx: AuthContext): Promise<User[]> {
    return this.users
      .find({ businessId: ctx.businessId })
      .sort({ role: 1, name: 1 })
      .lean();
  }

  async invite(ctx: AuthContext, input: InviteInput): Promise<User> {
    const token = randomToken();
    try {
      const doc = await this.users.create({
        businessId: ctx.businessId,
        email: input.email,
        name: input.name,
        role: input.role,
        status: 'invited',
        inviteTokenHash: sha256(token),
        inviteExpiresAt: new Date(Date.now() + INVITE_TTL_MS),
      });
      const user = doc.toObject();
      await this.sendInvitation(user, token);
      return user;
    } catch (err) {
      if (isDuplicateKey(err, 'email')) {
        throw new AppError('EMAIL_TAKEN', 'Ese email ya está registrado');
      }
      throw err;
    }
  }

  /** Token nuevo (invalida el anterior) y reenvío. */
  async resendInvitation(ctx: AuthContext, id: string): Promise<User> {
    const token = randomToken();
    const user = await this.users
      .findOneAndUpdate(
        { _id: id, businessId: ctx.businessId, status: 'invited' },
        {
          inviteTokenHash: sha256(token),
          inviteExpiresAt: new Date(Date.now() + INVITE_TTL_MS),
        },
        { returnDocument: 'after' },
      )
      .lean();
    if (!user) {
      await this.mustExist(ctx, id);
      throw new AppError(
        'INVALID_STATE',
        'Esa persona ya aceptó la invitación',
      );
    }
    await this.sendInvitation(user, token);
    return user;
  }

  async update(ctx: AuthContext, id: string, patch: UserPatch): Promise<User> {
    const current = await this.mustExist(ctx, id);

    if (patch.status === 'active' && current.status === 'invited') {
      throw new AppError(
        'INVALID_STATE',
        'La persona tiene que aceptar la invitación',
      );
    }
    const losesOwner =
      current.role === 'owner' &&
      current.status === 'active' &&
      ((patch.role !== undefined && patch.role !== 'owner') ||
        patch.status === 'disabled');
    if (
      losesOwner &&
      (await this.otherActiveOwners(ctx.businessId, current._id)) === 0
    ) {
      throw new AppError(
        'LAST_OWNER',
        'El negocio necesita al menos un dueño/a activo',
      );
    }

    const $set: Partial<User> = {};
    if (patch.name !== undefined) $set.name = patch.name;
    if (patch.phone !== undefined) $set.phone = patch.phone;
    if (patch.role !== undefined) $set.role = patch.role;
    if (patch.status !== undefined) $set.status = patch.status;

    const update: Record<string, unknown> = { $set };
    // Deshabilitar o cambiar de rol corta las sesiones abiertas al instante.
    if (
      patch.status === 'disabled' ||
      (patch.role && patch.role !== current.role)
    ) {
      update.$inc = { tokenVersion: 1 };
    }
    if (patch.status === 'disabled') {
      update.$unset = { inviteTokenHash: 1, inviteExpiresAt: 1 };
    }

    const user = await this.users
      .findOneAndUpdate(
        { _id: current._id, businessId: ctx.businessId },
        update,
        {
          returnDocument: 'after',
          runValidators: true,
        },
      )
      .lean();
    if (!user) throw notFound('Usuario');
    return user;
  }

  private async mustExist(ctx: AuthContext, id: string): Promise<User> {
    const user = await this.users
      .findOne({ _id: id, businessId: ctx.businessId })
      .lean();
    if (!user) throw notFound('Usuario');
    return user;
  }

  private otherActiveOwners(
    businessId: Types.ObjectId,
    exclude: Types.ObjectId,
  ) {
    return this.users.countDocuments({
      businessId,
      role: 'owner',
      status: 'active',
      _id: { $ne: exclude },
    });
  }

  private async sendInvitation(user: User, token: string): Promise<void> {
    const business = await this.businesses.findById(user.businessId).lean();
    await this.mail.send(
      invitationEmail({
        to: user.email,
        name: user.name,
        businessName: business?.name ?? 'Agendamos',
        role: user.role,
        link: `${this.config.get('WEB_ORIGIN', { infer: true })}/invitacion/${token}`,
      }),
    );
  }
}
