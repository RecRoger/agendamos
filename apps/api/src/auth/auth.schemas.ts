import { z } from 'zod';
import { zEmail, zPassword, zTimezone } from '../common/zod.pipe.js';
import { named } from '../docs/registry.js';

export const signupSchema = named(
  z
    .object({
      businessName: z
        .string()
        .trim()
        .min(2)
        .max(120)
        .meta({ example: 'Taller de Cerámica Ñandú' }),
      timezone: zTimezone.meta({ example: 'America/Argentina/Buenos_Aires' }),
      ownerName: z
        .string()
        .trim()
        .min(2)
        .max(120)
        .meta({ example: 'Ana Pérez' }),
      email: zEmail.meta({ example: 'ana@ejemplo.com' }),
      password: zPassword,
    })
    .strict(),
  'SignupBody',
  'Crea el negocio y su primer dueño/a.',
);
export type SignupBody = z.infer<typeof signupSchema>;

export const loginSchema = named(
  z
    .object({
      email: zEmail.meta({ example: 'ana@ejemplo.com' }),
      password: z.string().min(1).max(200),
    })
    .strict(),
  'LoginBody',
);
export type LoginBody = z.infer<typeof loginSchema>;

export const forgotSchema = named(
  z.object({ email: zEmail }).strict(),
  'ForgotPasswordBody',
);

export const resetSchema = named(
  z
    .object({
      token: z
        .string()
        .min(20)
        .max(200)
        .describe('Token del link recibido por email'),
      password: zPassword,
    })
    .strict(),
  'ResetPasswordBody',
);
export type ResetBody = z.infer<typeof resetSchema>;

export const tokenParamSchema = z.object({
  token: z.string().min(20).max(200),
});

export const acceptInvitationSchema = named(
  z
    .object({ name: z.string().trim().min(2).max(120), password: zPassword })
    .strict(),
  'AcceptInvitationBody',
);
export type AcceptInvitationBody = z.infer<typeof acceptInvitationSchema>;
