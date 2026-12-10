import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { UserRole } from '@agendamos/shared';
import type { Request } from 'express';
import type { AuthContext } from './auth.types.js';

export const IS_PUBLIC = 'isPublic';
export const ROLES = 'roles';

/** Ruta sin login (todo lo demás exige token). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Restringe a ciertos roles. Sin este decorador, cualquier usuario activo. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES, roles);

/** Inyecta el AuthContext del pedido. */
export const Auth = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthContext => {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (!req.auth) throw new Error('@Auth() usado en una ruta pública');
    return req.auth;
  },
);
