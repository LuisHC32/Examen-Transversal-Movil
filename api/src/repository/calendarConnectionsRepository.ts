import { pool } from '../db/pool';
import type { CalendarMode, CalendarProviderName } from '../services/calendar/types';

export interface CalendarConnectionRow {
  id: number;
  userId: number;
  provider: CalendarProviderName;
  modo: CalendarMode;
  cuenta: string | null;
  accessTokenEnc: string | null;
  refreshTokenEnc: string | null;
  expiresAt: Date | null;
  autoSync: boolean;
  lastSyncAt: Date | null;
  createdAt: Date;
}

interface RawConn {
  id: number;
  user_id: number;
  provider: CalendarProviderName;
  modo: CalendarMode;
  cuenta: string | null;
  access_token_enc: string | null;
  refresh_token_enc: string | null;
  expires_at: Date | null;
  auto_sync: boolean;
  last_sync_at: Date | null;
  created_at: Date;
}

function mapConn(row: RawConn): CalendarConnectionRow {
  return {
    id: row.id,
    userId: row.user_id,
    provider: row.provider,
    modo: row.modo,
    cuenta: row.cuenta,
    accessTokenEnc: row.access_token_enc,
    refreshTokenEnc: row.refresh_token_enc,
    expiresAt: row.expires_at,
    autoSync: row.auto_sync,
    lastSyncAt: row.last_sync_at,
    createdAt: row.created_at,
  };
}

export async function listConnectionsByUser(userId: number): Promise<CalendarConnectionRow[]> {
  const res = await pool.query<RawConn>(
    `SELECT id, user_id, provider, modo, cuenta, access_token_enc, refresh_token_enc,
            expires_at, auto_sync, last_sync_at, created_at
     FROM calendar_connections
     WHERE user_id = $1
     ORDER BY provider ASC`,
    [userId]
  );
  return res.rows.map(mapConn);
}

export async function findConnection(
  userId: number,
  provider: CalendarProviderName
): Promise<CalendarConnectionRow | null> {
  const res = await pool.query<RawConn>(
    `SELECT id, user_id, provider, modo, cuenta, access_token_enc, refresh_token_enc,
            expires_at, auto_sync, last_sync_at, created_at
     FROM calendar_connections
     WHERE user_id = $1 AND provider = $2`,
    [userId, provider]
  );
  if (res.rowCount === 0) return null;
  return mapConn(res.rows[0]);
}

export async function upsertConnection(input: {
  userId: number;
  provider: CalendarProviderName;
  modo: CalendarMode;
  cuenta: string | null;
  accessTokenEnc: string | null;
  refreshTokenEnc: string | null;
  expiresAt: Date | null;
}): Promise<CalendarConnectionRow> {
  const res = await pool.query<RawConn>(
    `INSERT INTO calendar_connections (
      user_id, provider, modo, cuenta, access_token_enc, refresh_token_enc, expires_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7)
    ON CONFLICT (user_id, provider)
    DO UPDATE SET
      modo = EXCLUDED.modo,
      cuenta = EXCLUDED.cuenta,
      access_token_enc = EXCLUDED.access_token_enc,
      refresh_token_enc = COALESCE(EXCLUDED.refresh_token_enc, calendar_connections.refresh_token_enc),
      expires_at = EXCLUDED.expires_at
    RETURNING id, user_id, provider, modo, cuenta, access_token_enc, refresh_token_enc,
              expires_at, auto_sync, last_sync_at, created_at`,
    [
      input.userId,
      input.provider,
      input.modo,
      input.cuenta,
      input.accessTokenEnc,
      input.refreshTokenEnc,
      input.expiresAt,
    ]
  );
  return mapConn(res.rows[0]);
}

export async function updateConnectionTokens(
  userId: number,
  provider: CalendarProviderName,
  accessTokenEnc: string,
  refreshTokenEnc: string | null,
  expiresAt: Date | null
): Promise<void> {
  await pool.query(
    `UPDATE calendar_connections
     SET access_token_enc = $3,
         refresh_token_enc = COALESCE($4, refresh_token_enc),
         expires_at = $5
     WHERE user_id = $1 AND provider = $2`,
    [userId, provider, accessTokenEnc, refreshTokenEnc, expiresAt]
  );
}

export async function updateConnectionAutoSync(
  userId: number,
  provider: CalendarProviderName,
  autoSync: boolean
): Promise<CalendarConnectionRow | null> {
  const res = await pool.query<RawConn>(
    `UPDATE calendar_connections
     SET auto_sync = $3
     WHERE user_id = $1 AND provider = $2
     RETURNING id, user_id, provider, modo, cuenta, access_token_enc, refresh_token_enc,
               expires_at, auto_sync, last_sync_at, created_at`,
    [userId, provider, autoSync]
  );
  if (res.rowCount === 0) return null;
  return mapConn(res.rows[0]);
}

export async function touchConnectionLastSync(
  userId: number,
  provider: CalendarProviderName
): Promise<void> {
  await pool.query(
    `UPDATE calendar_connections SET last_sync_at = now() WHERE user_id = $1 AND provider = $2`,
    [userId, provider]
  );
}

export async function deleteConnection(
  userId: number,
  provider: CalendarProviderName
): Promise<void> {
  await pool.query(
    `DELETE FROM calendar_connections WHERE user_id = $1 AND provider = $2`,
    [userId, provider]
  );
}
