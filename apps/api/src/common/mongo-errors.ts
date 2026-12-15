/** ¿Es un error de índice único de MongoDB (E11000), opcionalmente sobre `field`? */
export function isDuplicateKey(err: unknown, field?: string): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const e = err as { code?: number; keyPattern?: Record<string, unknown> };
  if (e.code !== 11000) return false;
  return (
    field === undefined || (e.keyPattern !== undefined && field in e.keyPattern)
  );
}
