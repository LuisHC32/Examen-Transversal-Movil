import { pool } from '../db/pool';
import type { AttendanceStatus } from './eventsRepository';
import type { EventStatus } from '../services/eventStatus';

export interface AttendeeRecord {
  userId: number;
  nombre: string;
  email: string;
  estado: AttendanceStatus;
  updatedAt: string;
}

export type UpsertAttendanceResult =
  | {
      status: 'ok';
      attendance: { eventId: number; userId: number; estado: AttendanceStatus; updatedAt: string };
      asistentesConfirmados: number;
      ownerId: number;
    }
  | { status: 'not_found' }
  | { status: 'not_allowed_status'; eventStatus: EventStatus }
  | { status: 'capacity_full' };

export async function upsertAttendance(
  eventId: number,
  userId: number,
  estado: AttendanceStatus
): Promise<UpsertAttendanceResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const evRes = await client.query<{
      id: number;
      owner_id: number;
      estado: EventStatus;
      visibilidad: 'privado' | 'publico';
      cupo: number | null;
    }>(
      `SELECT id, owner_id, estado, visibilidad, cupo
       FROM events
       WHERE id = $1 AND deleted_at IS NULL
       FOR UPDATE`,
      [eventId]
    );

    if (evRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return { status: 'not_found' };
    }

    const ev = evRes.rows[0];
    const isOwner = ev.owner_id === userId;
    const isVisibleToOther =
      ev.visibilidad === 'publico' &&
      (ev.estado === 'publicado' ||
        ev.estado === 'en_curso' ||
        ev.estado === 'suspendido' ||
        ev.estado === 'finalizado');

    if (!isOwner && !isVisibleToOther) {
      await client.query('ROLLBACK');
      return { status: 'not_found' };
    }

    if (ev.estado !== 'publicado' && ev.estado !== 'en_curso') {
      await client.query('ROLLBACK');
      return { status: 'not_allowed_status', eventStatus: ev.estado };
    }

    if (estado === 'asistire' && ev.cupo !== null) {
      const existingRes = await client.query<{ estado: AttendanceStatus }>(
        `SELECT estado FROM attendances WHERE event_id = $1 AND user_id = $2`,
        [eventId, userId]
      );
      const alreadyConfirmed = existingRes.rows[0]?.estado === 'asistire';

      if (!alreadyConfirmed) {
        const countRes = await client.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total
           FROM attendances
           WHERE event_id = $1 AND estado = 'asistire'`,
          [eventId]
        );
        const currentConfirmed = Number(countRes.rows[0]?.total ?? 0);
        if (currentConfirmed >= ev.cupo) {
          await client.query('ROLLBACK');
          return { status: 'capacity_full' };
        }
      }
    }

    const saved = await client.query<{
      event_id: number;
      user_id: number;
      estado: AttendanceStatus;
      updated_at: Date;
    }>(
      `INSERT INTO attendances (event_id, user_id, estado, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (event_id, user_id)
       DO UPDATE SET estado = EXCLUDED.estado, updated_at = now()
       RETURNING event_id, user_id, estado, updated_at`,
      [eventId, userId, estado]
    );

    const confirmedRes = await client.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total
       FROM attendances
       WHERE event_id = $1 AND estado = 'asistire'`,
      [eventId]
    );

    await client.query('COMMIT');
    const row = saved.rows[0];
    return {
      status: 'ok',
      attendance: {
        eventId: row.event_id,
        userId: row.user_id,
        estado: row.estado,
        updatedAt: row.updated_at.toISOString(),
      },
      asistentesConfirmados: Number(confirmedRes.rows[0]?.total ?? 0),
      ownerId: ev.owner_id,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function removeAttendance(
  eventId: number,
  userId: number
): Promise<{ status: 'ok'; ownerId: number } | { status: 'not_found' }> {
  const evRes = await pool.query<{
    id: number;
    owner_id: number;
    estado: EventStatus;
    visibilidad: 'privado' | 'publico';
  }>(
    `SELECT id, owner_id, estado, visibilidad
     FROM events
     WHERE id = $1 AND deleted_at IS NULL`,
    [eventId]
  );

  if (evRes.rowCount === 0) {
    return { status: 'not_found' };
  }

  const ev = evRes.rows[0];
  const isOwner = ev.owner_id === userId;
  const isVisibleToOther =
    ev.visibilidad === 'publico' &&
    (ev.estado === 'publicado' ||
      ev.estado === 'en_curso' ||
      ev.estado === 'suspendido' ||
      ev.estado === 'finalizado');

  if (!isOwner && !isVisibleToOther) {
    return { status: 'not_found' };
  }

  await pool.query('DELETE FROM attendances WHERE event_id = $1 AND user_id = $2', [
    eventId,
    userId,
  ]);
  return { status: 'ok', ownerId: ev.owner_id };
}

export async function listEventAttendees(
  eventId: number,
  ownerId: number
): Promise<AttendeeRecord[] | null> {
  const evRes = await pool.query<{ id: number }>(
    `SELECT id FROM events WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
    [eventId, ownerId]
  );
  if (evRes.rowCount === 0) {
    return null;
  }

  const res = await pool.query<{
    user_id: number;
    nombre: string;
    email: string;
    estado: AttendanceStatus;
    updated_at: Date;
  }>(
    `SELECT a.user_id, u.nombre, u.email, a.estado, a.updated_at
     FROM attendances a
     INNER JOIN users u ON u.id = a.user_id
     WHERE a.event_id = $1
     ORDER BY a.updated_at DESC`,
    [eventId]
  );

  return res.rows.map((r) => ({
    userId: r.user_id,
    nombre: r.nombre,
    email: r.email,
    estado: r.estado,
    updatedAt: r.updated_at.toISOString(),
  }));
}

export async function listInterestedAttendeeIds(eventId: number): Promise<number[]> {
  const res = await pool.query<{ user_id: number }>(
    `SELECT user_id
     FROM attendances
     WHERE event_id = $1 AND estado IN ('asistire', 'quizas')`,
    [eventId]
  );
  return res.rows.map((r) => r.user_id);
}
