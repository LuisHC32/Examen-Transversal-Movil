import { pool } from '../db/pool';

export type NotificationType = 'recordatorio' | 'cambio_estado' | 'prueba';
export type NotificationPushStatus = 'pendiente' | 'enviada' | 'error' | 'diferida' | 'omitida';

export interface NotificationRecord {
  id: number;
  userId: number;
  eventId: number | null;
  tipo: NotificationType;
  titulo: string;
  cuerpo: string;
  dedupeKey: string;
  leida: boolean;
  pushEstado: NotificationPushStatus;
  pushIntentos: number;
  createdAt: string;
}

interface RawNotificationRow {
  id: number;
  user_id: number;
  event_id: number | null;
  tipo: NotificationType;
  titulo: string;
  cuerpo: string;
  dedupe_key: string;
  leida: boolean;
  push_estado: NotificationPushStatus;
  push_intentos: number;
  created_at: Date;
}

function mapNotification(row: RawNotificationRow): NotificationRecord {
  return {
    id: row.id,
    userId: row.user_id,
    eventId: row.event_id,
    tipo: row.tipo,
    titulo: row.titulo,
    cuerpo: row.cuerpo,
    dedupeKey: row.dedupe_key,
    leida: row.leida,
    pushEstado: row.push_estado,
    pushIntentos: row.push_intentos,
    createdAt: row.created_at.toISOString(),
  };
}

export async function insertNotificationIfNew(input: {
  userId: number;
  eventId: number | null;
  tipo: NotificationType;
  titulo: string;
  cuerpo: string;
  dedupeKey: string;
  pushEstado: NotificationPushStatus;
  leida?: boolean;
}): Promise<NotificationRecord | null> {
  const res = await pool.query<RawNotificationRow>(
    `INSERT INTO notifications (user_id, event_id, tipo, titulo, cuerpo, dedupe_key, push_estado, leida)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (user_id, dedupe_key) DO NOTHING
     RETURNING id, user_id, event_id, tipo, titulo, cuerpo, dedupe_key, leida, push_estado, push_intentos, created_at`,
    [
      input.userId,
      input.eventId,
      input.tipo,
      input.titulo.slice(0, 120),
      input.cuerpo.slice(0, 300),
      input.dedupeKey.slice(0, 160),
      input.pushEstado,
      input.leida ?? false,
    ]
  );
  if (res.rowCount === 0) return null;
  return mapNotification(res.rows[0]);
}

export async function findExistingDedupeKeys(
  userId: number,
  dedupeKeys: string[]
): Promise<Set<string>> {
  if (dedupeKeys.length === 0) return new Set();
  const res = await pool.query<{ dedupe_key: string }>(
    `SELECT dedupe_key
     FROM notifications
     WHERE user_id = $1 AND dedupe_key = ANY($2::varchar[])`,
    [userId, dedupeKeys]
  );
  return new Set(res.rows.map((r) => r.dedupe_key));
}

export async function updateNotificationPushStatus(
  id: number,
  pushEstado: NotificationPushStatus,
  incrementAttempts: boolean
): Promise<NotificationRecord | null> {
  const res = await pool.query<RawNotificationRow>(
    `UPDATE notifications
     SET push_estado = $2,
         push_intentos = CASE WHEN $3 THEN push_intentos + 1 ELSE push_intentos END
     WHERE id = $1
     RETURNING id, user_id, event_id, tipo, titulo, cuerpo, dedupe_key, leida, push_estado, push_intentos, created_at`,
    [id, pushEstado, incrementAttempts]
  );
  if (res.rowCount === 0) return null;
  return mapNotification(res.rows[0]);
}

export async function listUserNotifications(
  userId: number,
  opts: { page: number; limit: number; soloNoLeidas?: boolean }
): Promise<{
  items: NotificationRecord[];
  total: number;
  unreadCount: number;
  page: number;
  limit: number;
}> {
  const conditions = ['user_id = $1'];
  if (opts.soloNoLeidas) {
    conditions.push('leida = false');
  }
  const where = conditions.join(' AND ');
  const offset = (opts.page - 1) * opts.limit;

  const [itemsRes, totalRes, unreadRes] = await Promise.all([
    pool.query<RawNotificationRow>(
      `SELECT id, user_id, event_id, tipo, titulo, cuerpo, dedupe_key, leida, push_estado, push_intentos, created_at
       FROM notifications
       WHERE ${where}
       ORDER BY created_at DESC, id DESC
       LIMIT $2 OFFSET $3`,
      [userId, opts.limit, offset]
    ),
    pool.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM notifications WHERE ${where}`,
      [userId]
    ),
    pool.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM notifications WHERE user_id = $1 AND leida = false`,
      [userId]
    ),
  ]);

  return {
    items: itemsRes.rows.map(mapNotification),
    total: Number(totalRes.rows[0]?.total ?? 0),
    unreadCount: Number(unreadRes.rows[0]?.total ?? 0),
    page: opts.page,
    limit: opts.limit,
  };
}

export async function markNotificationRead(
  userId: number,
  notificationId: number
): Promise<NotificationRecord | null> {
  const res = await pool.query<RawNotificationRow>(
    `UPDATE notifications
     SET leida = true
     WHERE id = $1 AND user_id = $2
     RETURNING id, user_id, event_id, tipo, titulo, cuerpo, dedupe_key, leida, push_estado, push_intentos, created_at`,
    [notificationId, userId]
  );
  if (res.rowCount === 0) return null;
  return mapNotification(res.rows[0]);
}

export async function markAllNotificationsRead(userId: number): Promise<number> {
  const res = await pool.query(
    `UPDATE notifications
     SET leida = true
     WHERE user_id = $1 AND leida = false`,
    [userId]
  );
  return res.rowCount ?? 0;
}

export async function listPendingDeliveries(): Promise<NotificationRecord[]> {
  const res = await pool.query<RawNotificationRow>(
    `SELECT id, user_id, event_id, tipo, titulo, cuerpo, dedupe_key, leida, push_estado, push_intentos, created_at
     FROM notifications
     WHERE push_estado = 'diferida'
        OR (push_estado = 'error' AND push_intentos < 3)
     ORDER BY created_at ASC, id ASC`
  );
  return res.rows.map(mapNotification);
}

export async function getEventRemindersForUser(
  eventId: number,
  userId: number
): Promise<number[] | null> {
  const res = await pool.query<{ minutos: number[] }>(
    `SELECT minutos FROM event_reminders WHERE event_id = $1 AND user_id = $2`,
    [eventId, userId]
  );
  if (res.rowCount === 0) return null;
  return res.rows[0].minutos;
}

export async function setEventRemindersForUser(
  eventId: number,
  userId: number,
  minutos: number[]
): Promise<number[]> {
  const res = await pool.query<{ minutos: number[] }>(
    `INSERT INTO event_reminders (event_id, user_id, minutos)
     VALUES ($1, $2, $3)
     ON CONFLICT (event_id, user_id)
     DO UPDATE SET minutos = EXCLUDED.minutos
     RETURNING minutos`,
    [eventId, userId, minutos]
  );
  return res.rows[0].minutos;
}
