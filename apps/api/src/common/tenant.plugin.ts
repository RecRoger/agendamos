import type { Aggregate, Query, Schema } from 'mongoose';

/**
 * Regla del proyecto: toda consulta sobre una colección con `businessId`
 * filtra por él. Este plugin hace fallar cualquier consulta que no lo incluya.
 *
 * Excepción explícita (procesos de sistema, login por email, links con token):
 *   Model.find(filtro).setOptions({ skipTenant: true })
 *   Model.aggregate(pipeline).option({ skipTenant: true })
 */
export class MissingTenantError extends Error {
  constructor(model: string, op: string) {
    super(`Consulta ${op} en ${model} sin businessId`);
    this.name = 'MissingTenantError';
  }
}

const QUERY_OPS = [
  'countDocuments',
  'deleteMany',
  'deleteOne',
  'distinct',
  'find',
  'findOne',
  'findOneAndDelete',
  'findOneAndReplace',
  'findOneAndUpdate',
  'replaceOne',
  'updateMany',
  'updateOne',
] as const;

declare module 'mongoose' {
  interface QueryOptions {
    skipTenant?: boolean;
  }
  interface AggregateOptions {
    skipTenant?: boolean;
  }
}

export function tenantPlugin(schema: Schema): void {
  for (const op of QUERY_OPS) {
    schema.pre(op, function (this: Query<unknown, unknown>) {
      if (this.getOptions().skipTenant) return;
      const filter = this.getFilter();
      if (filter.businessId === undefined || filter.businessId === null) {
        throw new MissingTenantError(this.model.modelName, op);
      }
    });
  }

  schema.pre('aggregate', function (this: Aggregate<unknown>) {
    if (this.options.skipTenant) return;
    const first = this.pipeline()[0] as { $match?: { businessId?: unknown } };
    if (first?.$match?.businessId === undefined) {
      throw new MissingTenantError(
        this.model()?.modelName ?? 'aggregate',
        'aggregate',
      );
    }
  });
}
