import { randomBytes } from 'node:crypto';

/** "Taller Cerámica Ñandú" → "taller-ceramica-nandu". */
export function slugify(text: string): string {
  const slug = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '');
  return slug || 'negocio';
}

/** Variante para cuando el slug ya existe: "taller-ceramica-x7k2". */
export function slugWithSuffix(base: string): string {
  const suffix = randomBytes(3).toString('hex').slice(0, 4);
  return `${base.slice(0, 55)}-${suffix}`;
}
