import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { USER_ROLES, type UserDto } from '@agendamos/shared';
import { z } from 'zod';
import type { AuthContext } from '../auth/auth.types.js';
import { Auth, Roles } from '../auth/decorators.js';
import { toUserDto } from '../common/dto.js';
import { zEmail, zIdParam, ZodPipe } from '../common/zod.pipe.js';
import {
  ApiErrors,
  ApiIdParam,
  ApiZodBody,
  ApiZodResponse,
  named,
} from '../docs/registry.js';
import { UserListSchema, UserSchema } from '../docs/responses.js';
import {
  type InviteInput,
  type UserPatch,
  UsersService,
} from './users.service.js';

const inviteSchema = named(
  z
    .object({
      email: zEmail.meta({ example: 'beto@ejemplo.com' }),
      name: z.string().trim().min(2).max(120).meta({ example: 'Beto' }),
      role: z.enum(USER_ROLES),
    })
    .strict(),
  'InviteBody',
);

const patchSchema = named(
  z
    .object({
      name: z.string().trim().min(2).max(120),
      phone: z.string().trim().max(30),
      role: z.enum(USER_ROLES),
      status: z.enum(['active', 'disabled']),
    })
    .partial()
    .strict(),
  'UserPatch',
  '`status: "disabled"` o un cambio de rol cortan las sesiones abiertas de esa persona.',
);

@ApiTags('Equipo')
@ApiBearerAuth()
@ApiErrors(401, 403)
@Controller('users')
@Roles('owner')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Listar dueños y tutores del negocio' })
  @ApiZodResponse(200, UserListSchema)
  async list(@Auth() ctx: AuthContext): Promise<{ items: UserDto[] }> {
    const users = await this.users.list(ctx);
    return { items: users.map(toUserDto) };
  }

  @Post('invitations')
  @ApiOperation({
    summary: 'Invitar a alguien al equipo',
    description:
      'Crea el usuario como `invited` y le envía un link de 48 h para elegir contraseña.',
  })
  @ApiZodBody(inviteSchema)
  @ApiZodResponse(201, UserSchema, 'Invitación creada')
  @ApiErrors(400, 409)
  async invite(
    @Auth() ctx: AuthContext,
    @Body(new ZodPipe(inviteSchema)) body: InviteInput,
  ): Promise<UserDto> {
    return toUserDto(await this.users.invite(ctx, body));
  }

  @Post(':id/invitations/resend')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Reenviar la invitación',
    description: 'Genera un link nuevo; el anterior deja de funcionar.',
  })
  @ApiIdParam()
  @ApiZodResponse(200, UserSchema)
  @ApiErrors(404, 409)
  async resend(
    @Auth() ctx: AuthContext,
    @Param(new ZodPipe(zIdParam)) params: { id: string },
  ): Promise<UserDto> {
    return toUserDto(await this.users.resendInvitation(ctx, params.id));
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Modificar a alguien del equipo',
    description:
      'Responde `LAST_OWNER` si el negocio quedaría sin dueño/a activo.',
  })
  @ApiIdParam()
  @ApiZodBody(patchSchema)
  @ApiZodResponse(200, UserSchema)
  @ApiErrors(400, 404, 409)
  async update(
    @Auth() ctx: AuthContext,
    @Param(new ZodPipe(zIdParam)) params: { id: string },
    @Body(new ZodPipe(patchSchema)) body: UserPatch,
  ): Promise<UserDto> {
    return toUserDto(await this.users.update(ctx, params.id, body));
  }
}
