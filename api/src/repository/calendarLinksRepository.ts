import { pool } from '../db/pool';
import type { CalendarProviderName } from '../services/calendar/types';

export type CalendarLinkSyncState = 'ok' | 'error' | 'pendiente';

export interface CalendarLinkRow {
  id: number;
  eventId: number;
  userId: number;
  provider: CalendarProviderName;
  externalId: string;
  etag: string | null;
  syncEstado: CalendarLinkSyncState;
  ultimoError: string | null;
  intentos: number;
  syncedAt: Date | null;
}

interface RawLink {
  id: number;
  event_id: number;
  user_id: number;
  provider: CalendarProviderName;
  external_id: string;
  etag: string | null;
  sync_estado: CalendarLinkSyncState;
  ultimo_error: string | null;
  intentos: number;
  synced_at: Date | null;
}

function mapLink(row: RawLink): CalendarLinkRow {
  return {
    id: row.id,
    eventId: row.event_id,
    userId: row.user_id,
    provider: row.provider,
    externalId: row.external_id,
    etag: row.etag,
    syncEstado: row.sync_estado,
    ultimoError: row.ultimo_error,
    intentos: row.intentos,
    syncedAt: row.synced_at,
  };
}

export async function findCalendarLink(
  eventId: number,
  userId: number,
  provider: CalendarProviderName
): Promise<CalendarLinkRow | null> {
  const res = await pool.query<RawLink>(
    `SELECT id, event_id, user_id, provider, external_id, etag, sync_estado, ultimo_error, intentos, synced_at
     FROM calendar_links
     WHERE event_id = $1 AND user_id = $2 AND provider = $3`,
    [eventId, userId, provider]
  );
  if (res.rowCount === 0) return null;
  return mapLink(res.rows[0]);
}

export async function listExportedExternalIds(
  userId: number,
  provider: CalendarProviderName
): Promise<Set<string>> {
  const res = await pool.query<{ external_id: string }>(
    `SELECT external_id FROM calendar_links WHERE user_id = $1 AND provider = $2`,
    [userId, provider]
  );
  return new Set(res.rows.map((r) => r.external_id));
}

export async function upsertCalendarLinkOk(input: {
  eventId: number;
  userId: number;
  provider: CalendarProviderName;
  externalId: string;
  etag?: string | null;
}): Promise<CalendarLinkRow> {
  const res = await pool.query<RawLink>(
    `INSERT INTO calendar_links (
      event_id, user_id, provider, external_id, etag, sync_estado, ultimo_error, intentos, synced_at
    ) VALUES ($1, $2, $3, $4, $5, 'ok', NULL, 0, now())
    ON CONFLICT (event_id, user_id, provider)
    DO UPDATE SET
      external_id = EXCLUDED.external_id,
      etag = EXCLUDED.etag,
      sync_estado = 'ok',
      ultimo_error = NULL,
      intentos = 0,
      synced_at = now()
    RETURNING id, event_id, user_id, provider, external_id, etag, sync_estado, ultimo_error, intentos, synced_at`,
    [input.eventId, input.userId, input.provider, input.externalId, input.etag ?? null]
  );
  return mapLink(res.rows[0]);
}

export async function upsertCalendarLinkError(input: {
  eventId: number;
  userId: number;
  provider: CalendarProviderName;
  externalIdFallback: string;
  errorMessage: string;
}): Promise<CalendarLinkRow> {
  const res = await pool.query<RawLink>(
    `INSERT INTO calendar_links (
      event_id, user_id, provider, external_id, sync_estado, ultimo_error, intentos
    ) VALUES ($1, $2, $3, $4, 'error', $5, 1)
    ON CONFLICT (event_id, user_id, provider)
    DO UPDATE SET
      sync_estado = 'error',
      ultimo_error = $5,
      intentos = calendar_links.intentos + 1
    RETURNING id, event_id, user_id, provider, external_id, etag, sync_estado, ultimo_error, intentos, synced_at`,
    [
      input.eventId,
      input.userId,
      input.provider,
      input.externalIdFallback,
      input.errorMessage.slice(0, 300),
    ]
  );
  return mapLink(res.rows[0]);
}

export async function deleteCalendarLink(
  eventId: number,
  userId: number,
  provider: CalendarProviderName
): Promise<void> {
  await pool.query(
    `DELETE FROM calendar_links WHERE event_id = $1 AND user_id = $2 AND provider = $3`,
    [eventId, userId, provider]
  );
}

export async function deleteCalendarLinksForConnection(
  userId: number,
  provider: CalendarProviderName
): Promise<void> {
  await pool.query(
    `DELETE FROM calendar_links WHERE user_id = $1 AND provider = $2`,
    [userId, provider]
  );
}

export async function deleteSandboxCalendarLinks(
  userId: number,
  provider: CalendarProviderName
): Promise<void> {
  await pool.query(
    `DELETE FROM calendar_links
     WHERE user_id = $1 AND provider = $2 AND external_id LIKE 'sb-exp-%'`,
    [userId, provider]
  );
}

export async function listRetryableCalendarLinks(): Promise<CalendarLinkRow[]> {
  const res = await pool.query<RawLink>(
    `SELECT id, event_id, user_id, provider, external_id, etag, sync_estado, ultimo_error, intentos, synced_at
     FROM calendar_links
     WHERE sync_estado IN ('error', 'pendiente') AND intentos < 5`
  );
  return res.rows.map(mapLink);
}
