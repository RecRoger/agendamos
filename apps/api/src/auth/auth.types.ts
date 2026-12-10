import type { UserRole } from '@agendamos/shared';
import type { Types } from 'mongoose';

/** Quién hace el pedido. `businessId` sale de acá, nunca del body. */
export interface AuthContext {
  userId: Types.ObjectId;
  businessId: Types.ObjectId;
  role: UserRole;
}

export interface AccessPayload {
  sub: string;
  bid: string;
  role: UserRole;
  /** tokenVersion del usuario al emitirlo. */
  tv: number;
}

export interface RefreshPayload {
  sub: string;
  bid: string;
  tv: number;
}

declare module 'express' {
  interface Request {
    auth?: AuthContext;
  }
}
