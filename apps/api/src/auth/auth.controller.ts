import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type {
  AuthResponse,
  InvitationInfo,
  MeResponse,
  RefreshResponse,
} from '@agendamos/shared';
import type { Request, Response } from 'express';
import { toBusinessDto, toUserDto } from '../common/dto.js';
import { AppError } from '../common/errors.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { User } from '../database/models.js';
import {
  ApiErrors,
  ApiTokenParam,
  ApiZodBody,
  ApiZodResponse,
} from '../docs/registry.js';
import {
  AuthResponseSchema,
  InvitationInfoSchema,
  MeResponseSchema,
  RefreshResponseSchema,
} from '../docs/responses.js';
import {
  type AcceptInvitationBody,
  acceptInvitationSchema,
  forgotSchema,
  type LoginBody,
  loginSchema,
  type ResetBody,
  resetSchema,
  type SignupBody,
  signupSchema,
  tokenParamSchema,
} from './auth.schemas.js';
import { AuthService } from './auth.service.js';
import type { AuthContext } from './auth.types.js';
import { Auth, Public } from './decorators.js';
import { REFRESH_COOKIE, TokensService } from './tokens.service.js';

/** Pedidos por minuto y por IP en las rutas sensibles. */
const STRICT = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('Autenticación')
@Controller('auth')
@Public()
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokensService,
  ) {}

  @Post('signup')
  @Throttle(STRICT)
  @ApiOperation({
    summary: 'Crear un negocio con su dueño/a',
    description:
      'Crea negocio, dueño/a y plantillas de sistema en una transacción. Inicia sesión.',
  })
  @ApiZodBody(signupSchema)
  @ApiZodResponse(
    201,
    AuthResponseSchema,
    'Negocio creado; setea la cookie `refresh_token`',
  )
  @ApiErrors(400, 409, 429)
  async signup(
    @Body(new ZodPipe(signupSchema)) body: SignupBody,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const { user, business } = await this.auth.signup(body);
    return {
      ...(await this.startSession(res, user)),
      business: toBusinessDto(business),
    };
  }

  @Post('login')
  @HttpCode(200)
  @Throttle(STRICT)
  @ApiOperation({ summary: 'Ingresar con email y contraseña' })
  @ApiZodBody(loginSchema)
  @ApiZodResponse(
    200,
    AuthResponseSchema,
    'Sesión iniciada; setea la cookie `refresh_token`',
  )
  @ApiErrors(400, 401, 429)
  async login(
    @Body(new ZodPipe(loginSchema)) body: LoginBody,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.startSession(res, await this.auth.login(body));
  }

  /** Usa la cookie httpOnly y la renueva. */
  @Post('refresh')
  @HttpCode(200)
  @ApiCookieAuth()
  @ApiOperation({
    summary: 'Renovar el access token',
    description:
      'Usa la cookie httpOnly `refresh_token` (30 días) y la reemplaza por una nueva.',
  })
  @ApiZodResponse(200, RefreshResponseSchema)
  @ApiErrors(401)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RefreshResponse> {
    const raw: unknown = req.cookies?.[REFRESH_COOKIE];
    if (typeof raw !== 'string') throw sessionExpired();
    const payload = await this.tokens.verifyRefresh(raw).catch(() => {
      throw sessionExpired();
    });
    const user = await this.auth.userForRefresh(
      payload.sub,
      payload.bid,
      payload.tv,
    );
    await this.tokens.setRefreshCookie(res, user);
    return { accessToken: await this.tokens.signAccess(user) };
  }

  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Cerrar sesión (borra la cookie)' })
  @ApiResponse({ status: 204, description: 'Cookie borrada' })
  logout(@Res({ passthrough: true }) res: Response): void {
    this.tokens.clearRefreshCookie(res);
  }

  @Post('password/forgot')
  @HttpCode(204)
  @Throttle(STRICT)
  @ApiOperation({
    summary: 'Pedir link para restablecer la contraseña',
    description:
      'Responde 204 siempre, exista o no el email. El link vence en 1 hora.',
  })
  @ApiZodBody(forgotSchema)
  @ApiResponse({ status: 204, description: 'Pedido recibido' })
  @ApiErrors(400, 429)
  async forgot(
    @Body(new ZodPipe(forgotSchema)) body: { email: string },
  ): Promise<void> {
    await this.auth.forgotPassword(body.email);
  }

  @Post('password/reset')
  @HttpCode(204)
  @Throttle(STRICT)
  @ApiOperation({
    summary: 'Elegir contraseña nueva con el link',
    description: 'Corta todas las sesiones abiertas de esa persona.',
  })
  @ApiZodBody(resetSchema)
  @ApiResponse({ status: 204, description: 'Contraseña cambiada' })
  @ApiErrors(400, 404, 429)
  async reset(@Body(new ZodPipe(resetSchema)) body: ResetBody): Promise<void> {
    await this.auth.resetPassword(body);
  }

  @Get('invitations/:token')
  @ApiOperation({ summary: 'Ver una invitación pendiente' })
  @ApiTokenParam()
  @ApiZodResponse(200, InvitationInfoSchema)
  @ApiErrors(404)
  getInvitation(
    @Param(new ZodPipe(tokenParamSchema)) params: { token: string },
  ): Promise<InvitationInfo> {
    return this.auth.getInvitation(params.token);
  }

  @Post('invitations/:token/accept')
  @HttpCode(200)
  @Throttle(STRICT)
  @ApiOperation({
    summary: 'Aceptar una invitación',
    description:
      'Elige nombre y contraseña, activa la cuenta e inicia sesión. El link es de un solo uso.',
  })
  @ApiTokenParam()
  @ApiZodBody(acceptInvitationSchema)
  @ApiZodResponse(200, AuthResponseSchema)
  @ApiErrors(400, 404, 429)
  async acceptInvitation(
    @Param(new ZodPipe(tokenParamSchema)) params: { token: string },
    @Body(new ZodPipe(acceptInvitationSchema)) body: AcceptInvitationBody,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const user = await this.auth.acceptInvitation(params.token, body);
    return this.startSession(res, user);
  }

  private async startSession(res: Response, user: User): Promise<AuthResponse> {
    await this.tokens.setRefreshCookie(res, user);
    return {
      accessToken: await this.tokens.signAccess(user),
      user: toUserDto(user),
    };
  }
}

@ApiTags('Autenticación')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  @ApiOperation({ summary: 'Usuario actual y su negocio' })
  @ApiZodResponse(200, MeResponseSchema)
  @ApiErrors(401)
  async me(@Auth() ctx: AuthContext): Promise<MeResponse> {
    const [user, business] = await Promise.all([
      this.auth.userForMe(ctx),
      this.auth.getBusiness(ctx.businessId),
    ]);
    return { user: toUserDto(user), business: toBusinessDto(business) };
  }
}

const sessionExpired = () =>
  new AppError('UNAUTHENTICATED', 'Sesión vencida, volvé a ingresar');
