import { slugify, slugWithSuffix } from './slug.js';

describe('slugify', () => {
  it('quita acentos, eñes y símbolos', () => {
    expect(slugify('Taller Cerámica Ñandú!')).toBe('taller-ceramica-nandu');
  });

  it('no deja guiones al principio ni al final', () => {
    expect(slugify('  --Arte & Barro--  ')).toBe('arte-barro');
  });

  it('usa "negocio" si no queda nada', () => {
    expect(slugify('¡¡¡')).toBe('negocio');
  });

  it('agrega un sufijo válido', () => {
    expect(slugWithSuffix('arte-barro')).toMatch(/^arte-barro-[a-f0-9]{4}$/);
  });
});
