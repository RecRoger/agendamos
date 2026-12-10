import { createHash, randomBytes } from 'node:crypto';

/** Token aleatorio para links (invitación, reseteo, reserva). Va solo en el link. */
export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Lo que se guarda en la base en lugar del token. */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
