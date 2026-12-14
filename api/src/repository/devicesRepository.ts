import { pool } from '../db/pool';

export type DevicePlatform = 'android' | 'ios' | 'web';

export interface DeviceTokenRecord {
  id: number;
  userId: number;
  expoPushToken: string;
  deviceId: string;
  plataforma: DevicePlatform;
  nombre: string | null;
  createdAt: string;
  lastSeenAt: string;
}

interface RawDeviceRow {
  id: number;
  user_id: number;
  expo_push_token: string;
  device_id: string;
  plataforma: DevicePlatform;
  nombre: string | null;
  created_at: Date;
  last_seen_at: Date;
}

function mapDevice(row: RawDeviceRow): DeviceTokenRecord {
  return {
    id: row.id,
    userId: row.user_id,
    expoPushToken: row.expo_push_token,
    deviceId: row.device_id,
    plataforma: row.plataforma,
    nombre: row.nombre,
    createdAt: row.created_at.toISOString(),
    lastSeenAt: row.last_seen_at.toISOString(),
  };
}

export async function upsertDeviceToken(input: {
  userId: number;
  expoPushToken: string;
  deviceId: string;
  plataforma: DevicePlatform;
  nombre: string | null;
}): Promise<DeviceTokenRecord> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Eliminar un registro previo del mismo dispositivo con otro token para evitar duplicados
    await client.query(
      `DELETE FROM device_tokens
       WHERE user_id = $1 AND device_id = $2 AND expo_push_token <> $3`,
      [input.userId, input.deviceId, input.expoPushToken]
    );

    const res = await client.query<RawDeviceRow>(
      `INSERT INTO device_tokens (user_id, expo_push_token, device_id, plataforma, nombre, last_seen_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (expo_push_token)
       DO UPDATE SET
         user_id = EXCLUDED.user_id,
         device_id = EXCLUDED.device_id,
         plataforma = EXCLUDED.plataforma,
         nombre = EXCLUDED.nombre,
         last_seen_at = now()
       RETURNING id, user_id, expo_push_token, device_id, plataforma, nombre, created_at, last_seen_at`,
      [input.userId, input.expoPushToken, input.deviceId, input.plataforma, input.nombre]
    );
    await client.query('COMMIT');
    return mapDevice(res.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteDeviceByDeviceId(userId: number, deviceId: string): Promise<void> {
  await pool.query('DELETE FROM device_tokens WHERE user_id = $1 AND device_id = $2', [
    userId,
    deviceId,
  ]);
}

export async function deleteDeviceByToken(expoPushToken: string): Promise<void> {
  await pool.query('DELETE FROM device_tokens WHERE expo_push_token = $1', [expoPushToken]);
}

export async function listUserDeviceTokens(userId: number): Promise<DeviceTokenRecord[]> {
  const res = await pool.query<RawDeviceRow>(
    `SELECT id, user_id, expo_push_token, device_id, plataforma, nombre, created_at, last_seen_at
     FROM device_tokens
     WHERE user_id = $1
     ORDER BY last_seen_at DESC`,
    [userId]
  );
  return res.rows.map(mapDevice);
}
