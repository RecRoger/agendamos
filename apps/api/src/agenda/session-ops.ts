import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Connection, Model, Types } from 'mongoose';
import { type Booking, type ClassSession, M } from '../database/models.js';

export interface CancelResult {
  /** Sesiones marcadas como canceladas (tenían reservas). */
  cancelled: number;
  /** Sesiones borradas (nunca tuvieron reservas). */
  deleted: number;
  /** Reservas confirmadas que se cancelaron. */
  cancelledBookings: number;
}

/**
 * Cancelación de sesiones por el negocio (docs/modelo-datos.md, "Cancelación
 * de una sesión por el taller"): la sesión queda `cancelled` y sus reservas
 * confirmadas se cancelan a tiempo, con crédito de recuperación (salvo las que
 * ya eran recuperaciones). Los avisos por email llegan en la fase 5.
 */
@Injectable()
export class SessionOps {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(M.Session) private readonly sessions: Model<ClassSession>,
    @InjectModel(M.Booking) private readonly bookings: Model<Booking>,
  ) {}

  /**
   * Cancela sesiones `scheduled`. Con `deleteUnbooked`, las que nunca
   * tuvieron reservas se borran en vez de quedar canceladas (al editar o
   * terminar una serie no tiene sentido dejarlas en el calendario).
   */
  cancel(
    businessId: Types.ObjectId,
    sessionIds: Types.ObjectId[],
    recoveryDays: number,
    opts: { deleteUnbooked?: boolean } = {},
  ): Promise<CancelResult> {
    const result: CancelResult = {
      cancelled: 0,
      deleted: 0,
      cancelledBookings: 0,
    };
    if (sessionIds.length === 0) return Promise.resolve(result);

    return this.connection.transaction(async (tx) => {
      const targets = await this.sessions
        .find({ businessId, _id: { $in: sessionIds }, status: 'scheduled' })
        .select('startAt')
        .session(tx)
        .lean();
      const booked = new Set(
        (
          await this.bookings
            .distinct('sessionId', {
              businessId,
              sessionId: { $in: targets.map((s) => s._id) },
            })
            .session(tx)
        ).map(String),
      );

      const toDelete = opts.deleteUnbooked
        ? targets.filter((s) => !booked.has(s._id.toString()))
        : [];
      const toCancel = opts.deleteUnbooked
        ? targets.filter((s) => booked.has(s._id.toString()))
        : targets;

      if (toDelete.length) {
        const res = await this.sessions.deleteMany(
          { businessId, _id: { $in: toDelete.map((s) => s._id) } },
          { session: tx },
        );
        result.deleted = res.deletedCount;
      }
      if (toCancel.length) {
        const res = await this.sessions.updateMany(
          { businessId, _id: { $in: toCancel.map((s) => s._id) } },
          { $set: { status: 'cancelled', bookedCount: 0 } },
          { session: tx },
        );
        result.cancelled = res.modifiedCount;
        for (const s of toCancel) {
          result.cancelledBookings += await this.cancelBookings(
            businessId,
            s,
            recoveryDays,
            tx,
          );
        }
      }
      return result;
    });
  }

  private async cancelBookings(
    businessId: Types.ObjectId,
    session: Pick<ClassSession, '_id' | 'startAt'>,
    recoveryDays: number,
    tx: ClientSession,
  ): Promise<number> {
    const now = new Date();
    const base = {
      status: 'cancelled' as const,
      cancelledAt: now,
      cancelledBy: 'session_cancelled' as const,
      cancelledInTime: true,
    };
    const filter = {
      businessId,
      sessionId: session._id,
      status: 'confirmed' as const,
    };
    const withCredit = await this.bookings.updateMany(
      { ...filter, source: { $ne: 'recovery' } },
      {
        $set: {
          ...base,
          recoverableUntil: new Date(
            session.startAt.getTime() + recoveryDays * 86_400_000,
          ),
        },
      },
      { session: tx },
    );
    // Una recuperación cancelada no genera un crédito nuevo.
    const recoveries = await this.bookings.updateMany(
      { ...filter, source: 'recovery' },
      { $set: base },
      { session: tx },
    );
    return withCredit.modifiedCount + recoveries.modifiedCount;
  }
}
