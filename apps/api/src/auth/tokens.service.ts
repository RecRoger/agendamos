import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { CookieOptions, Response } from 'express';
import type { Env } from '../config/env.js';
import type { User } from '../database/models.js';
import type { AccessPayload, RefreshPayload } from './auth.types.js';

export const REFRESH_COOKIE = 'refresh_token';
const ACCESS_TTL = '15m';
const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;

@Injectable()
export class TokensService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  signAccess(user: User): Promise<string> {
    const payload: AccessPayload = {
      sub: user._id.toString(),
      bid: user.businessId.toString(),
      role: user.role,
      tv: user.tokenVersion,
    };
    return this.jwt.signAsync(payload, {
      secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
      expiresIn: ACCESS_TTL,
    });
  }

  verifyAccess(token: string): Promise<AccessPayload> {
    return this.jwt.verifyAsync<AccessPayload>(token, {
      secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
    });
  }

  /** Emite un refresh token nuevo y lo deja en la cookie httpOnly. */
  async setRefreshCookie(res: Response, user: User): Promise<void> {
    const payload: RefreshPayload = {
      sub: user._id.toString(),
      bid: user.businessId.toString(),
      tv: user.tokenVersion,
    };
    const token = await this.jwt.signAsync(payload, {
      secret: this.config.get('JWT_REFRESH_SECRET', { infer: true }),
      expiresIn: REFRESH_TTL_SECONDS,
    });
    res.cookie(REFRESH_COOKIE, token, {
      ...this.cookieOptions(),
      maxAge: REFRESH_TTL_SECONDS * 1000,
    });
  }

  verifyRefresh(token: string): Promise<RefreshPayload> {
    return this.jwt.verifyAsync<RefreshPayload>(token, {
      secret: this.config.get('JWT_REFRESH_SECRET', { infer: true }),
    });
  }

  clearRefreshCookie(res: Response): void {
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
  }

  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.get('NODE_ENV', { infer: true }) === 'production',
      sameSite: 'strict',
      path: '/api/v1/auth',
    };
  }
}
