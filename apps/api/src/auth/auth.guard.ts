import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectModel } from '@nestjs/mongoose';
import type { UserRole } from '@agendamos/shared';
import type { Request } from 'express';
import { Model, Types } from 'mongoose';
import { AppError } from '../common/errors.js';
import { M, type User } from '../database/models.js';
import { IS_PUBLIC, ROLES } from './decorators.js';
import { TokensService } from './tokens.service.js';

/**
 * Guard global: toda ruta exige access token salvo `@Public()`.
 * Relee el usuario en cada pedido para que deshabilitar o cambiar la
 * contraseña corte el acceso al instante (tokenVersion).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokensService,
    @InjectModel(M.User) private readonly users: Model<User>,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets))
      return true;

    const req = ctx.switchToHttp().getRequest<Request>();
    const token = bearer(req);
    if (!token) throw unauthenticated();

    const payload = await this.tokens.verifyAccess(token).catch(() => {
      throw unauthenticated();
    });
    if (
      !Types.ObjectId.isValid(payload.sub) ||
      !Types.ObjectId.isValid(payload.bid)
    ) {
      throw unauthenticated();
    }

    const user = await this.users
      .findOne({ _id: payload.sub, businessId: payload.bid })
      .select('status role tokenVersion businessId')
      .lean();
    if (!user || user.status !== 'active' || user.tokenVersion !== payload.tv) {
      throw unauthenticated();
    }

    req.auth = {
      userId: user._id,
      businessId: user.businessId,
      role: user.role,
    };

    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(
      ROLES,
      targets,
    );
    if (roles && !roles.includes(user.role)) {
      throw new AppError('FORBIDDEN', 'No tenés permiso para esta acción');
    }
    return true;
  }
}

function bearer(req: Request): string | undefined {
  const [scheme, token] = req.headers.authorization?.split(' ') ?? [];
  return scheme === 'Bearer' && token ? token : undefined;
}

function unauthenticated() {
  return new AppError('UNAUTHENTICATED', 'Sesión inválida o vencida');
}
