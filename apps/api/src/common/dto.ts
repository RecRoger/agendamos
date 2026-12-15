import type { BusinessDto, UserDto } from '@agendamos/shared';
import type { Business, User } from '../database/models.js';

// Documentos → respuestas HTTP. Nunca devolver documentos crudos (hashes, tokens).

export function toUserDto(u: User): UserDto {
  return {
    id: u._id.toString(),
    businessId: u.businessId.toString(),
    email: u.email,
    name: u.name,
    role: u.role,
    status: u.status,
    ...(u.phone ? { phone: u.phone } : {}),
  };
}

export function toBusinessDto(b: Business): BusinessDto {
  return {
    id: b._id.toString(),
    name: b.name,
    slug: b.slug,
    timezone: b.timezone,
    vocabulary: b.vocabulary,
    rules: b.rules,
    contact: b.contact ?? {},
    currency: b.currency,
    plan: {
      code: b.plan.code,
      ...(b.plan.trialEndsAt
        ? { trialEndsAt: b.plan.trialEndsAt.toISOString() }
        : {}),
    },
  };
}
