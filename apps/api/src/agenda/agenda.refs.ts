import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { notFound } from '../common/errors.js';
import {
  type Activity,
  type Business,
  M,
  type User,
} from '../database/models.js';
import { fieldError } from './agenda.zod.js';

/**
 * Carga y valida lo que una serie o sesión referencia, siempre dentro del
 * negocio del pedido (un id de otro negocio da "no encontrado").
 */
@Injectable()
export class AgendaRefs {
  constructor(
    @InjectModel(M.Business) private readonly businesses: Model<Business>,
    @InjectModel(M.Activity) private readonly activities: Model<Activity>,
    @InjectModel(M.User) private readonly users: Model<User>,
  ) {}

  async business(businessId: Types.ObjectId): Promise<Business> {
    const b = await this.businesses.findById(businessId).lean();
    if (!b) throw notFound('Negocio');
    return b;
  }

  async activity(businessId: Types.ObjectId, id: string): Promise<Activity> {
    const a = await this.activities.findOne({ _id: id, businessId }).lean();
    if (!a || !a.active)
      throw fieldError('activityId', 'Actividad no encontrada');
    return a;
  }

  /** Responsable opcional: tiene que ser del equipo y no estar dado de baja. */
  async tutor(
    businessId: Types.ObjectId,
    id: string | null | undefined,
  ): Promise<User | undefined> {
    if (!id) return undefined;
    const u = await this.users.findOne({ _id: id, businessId }).lean();
    if (!u || u.status === 'disabled') {
      throw fieldError('tutorId', 'Esa persona no está en el equipo');
    }
    return u;
  }
}
