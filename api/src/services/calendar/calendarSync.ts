import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { getAllowedOrigins, getJwtSecret } from '../../config';
import { pool } from '../../db/pool';
import {
  CalendarConnectionRow,
  findConnection,
  listConnectionsByUser,
  touchConnectionLastSync,
  updateConnectionTokens,
} from '../../repository/calendarConnectionsRepository';
import {
  deleteCalendarLink,
  findCalendarLink,
  listExportedExternalIds,
  listRetryableCalendarLinks,
  upsertCalendarLinkError,
  upsertCalendarLinkOk,
} from '../../repository/calendarLinksRepository';
import { findUserById } from '../../repository/usersRepository';
import { registerSchedulerHook } from '../reminderScheduler';
import { parseIcs } from './ics';
import { getCalendarProvider } from './registry';
import { withRetry } from './retry';
import { SandboxCalendarProvider } from './sandboxProvider';
import { decryptToken, encryptToken } from './tokenCrypto';
import {
  CalendarProvider,
  CalendarProviderName,
  ConnectionContext,
  ExternalEvent,
  ExternalEventInput,
  ProviderHttpError,
} from './types';

export class CalendarUnavailableError extends Error {
  readonly provider: CalendarProviderName;
  constructor(provider: CalendarProviderName) {
    const label = provider === 'google' ? 'Google Calendar' : 'Outlook Calendar';
    super(`No se pudo sincronizar con ${label}. Inténtalo más tarde.`);
    this.name = 'CalendarUnavailableError';
    this.provider = provider;
  }
}

// Almacenamiento en memoria de state ya consumidos (un solo uso, vence en 10 min)
const consumedStateJtis = new Map<string, number>();

function pruneConsumedStates(): void {
  const now = Date.now();
  for (const [jti, exp] of consumedStateJtis.entries()) {
    if (exp <= now) consumedStateJtis.delete(jti);
  }
}

const ALLOWED_APP_RETURN_SCHEMES = new Set(['eventos:', 'exp:', 'exps:']);

export function isSafeOAuthReturnUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    if (ALLOWED_APP_RETURN_SCHEMES.has(parsed.protocol)) {
      return parsed.toString();
    }
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      getAllowedOrigins().includes(parsed.origin)
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function createOAuthState(
  userId: number,
  provider: CalendarProviderName,
  returnUrl?: string | null
): string {
  pruneConsumedStates();
  const jti = crypto.randomUUID();
  const safeReturnUrl = isSafeOAuthReturnUrl(returnUrl);
  const payload: Record<string, string> = { sub: String(userId), provider, jti };
  if (safeReturnUrl) {
    payload.returnUrl = safeReturnUrl;
  }
  return jwt.sign(payload, getJwtSecret(), {
    algorithm: 'HS256',
    expiresIn: '10m',
  });
}

export function verifyAndConsumeOAuthState(
  state: string,
  expectedProvider: CalendarProviderName
): { userId: number; provider: CalendarProviderName; returnUrl: string | null } | null {
  pruneConsumedStates();
  try {
    const decoded = jwt.verify(state, getJwtSecret(), { algorithms: ['HS256'] });
    if (!decoded || typeof decoded !== 'object') return null;
    const obj = decoded as Record<string, unknown>;
    const sub = typeof obj.sub === 'string' && /^[1-9]\d*$/.test(obj.sub) ? Number(obj.sub) : NaN;
    const provider = obj.provider;
    const jti = typeof obj.jti === 'string' ? obj.jti : '';

    if (!Number.isInteger(sub) || sub <= 0 || provider !== expectedProvider || !jti) {
      return null;
    }

    if (consumedStateJtis.has(jti)) {
      return null;
    }

    const expMs = typeof obj.exp === 'number' ? obj.exp * 1000 : Date.now() + 10 * 60 * 1000;
    consumedStateJtis.set(jti, expMs);
    return {
      userId: sub,
      provider: expectedProvider,
      returnUrl: isSafeOAuthReturnUrl(obj.returnUrl),
    };
  } catch {
    return null;
  }
}

function resolveProviderForConnection(conn: CalendarConnectionRow): CalendarProvider {
  const configured = getCalendarProvider(conn.provider);
  if (conn.modo === 'sandbox' && configured.modo === 'real') {
    return new SandboxCalendarProvider(conn.provider);
  }
  return configured;
}

function buildConnectionContext(conn: CalendarConnectionRow): ConnectionContext {
  return {
    userId: conn.userId,
    provider: conn.provider,
    modo: conn.modo,
    accessToken: conn.accessTokenEnc ? decryptToken(conn.accessTokenEnc) : null,
    refreshToken: conn.refreshTokenEnc ? decryptToken(conn.refreshTokenEnc) : null,
    expiresAt: conn.expiresAt,
  };
}

function makeUnauthorizedRefresher(
  provider: CalendarProvider,
  connCtx: ConnectionContext
): () => Promise<boolean> {
  return async () => {
    if (!provider.refreshTokens || !connCtx.refreshToken) {
      return false;
    }
    try {
      const refreshed = await provider.refreshTokens(connCtx.refreshToken);
      connCtx.accessToken = refreshed.accessToken;
      if (refreshed.refreshToken) {
        connCtx.refreshToken = refreshed.refreshToken;
      }
      connCtx.expiresAt = refreshed.expiresAt;
      await updateConnectionTokens(
        connCtx.userId,
        connCtx.provider,
        encryptToken(refreshed.accessToken),
        refreshed.refreshToken ? encryptToken(refreshed.refreshToken) : null,
        refreshed.expiresAt
      );
      return true;
    } catch {
      return false;
    }
  };
}

let customRetrySleepForTest: ((ms: number) => Promise<void>) | undefined;
export function setCalendarRetrySleepForTest(fn?: (ms: number) => Promise<void>): void {
  customRetrySleepForTest = fn;
}

interface OwnedEventForSync {
  id: number;
  titulo: string;
  descripcion: string;
  lugar: string | null;
  starts_at: Date;
  ends_at: Date;
  zona_horaria: string;
  estado: string;
  provider: string | null;
  deleted_at: Date | null;
}

export async function syncEventsToProvider(
  userId: number,
  providerName: CalendarProviderName,
  opts?: { eventIds?: number[]; sleep?: (ms: number) => Promise<void> }
): Promise<{ sincronizados: number; errores: number }> {
  const conn = await findConnection(userId, providerName);
  if (!conn) {
    throw new Error('No hay conexión activa para ese proveedor.');
  }

  const provider = resolveProviderForConnection(conn);
  const connCtx = buildConnectionContext(conn);
  const sleep = opts?.sleep ?? customRetrySleepForTest;
  const onUnauthorized = makeUnauthorizedRefresher(provider, connCtx);

  const params: unknown[] = [userId, providerName];
  let filterSql = '';
  if (opts?.eventIds && opts.eventIds.length > 0) {
    params.push(opts.eventIds);
    filterSql = `AND e.id = ANY($3::int[])`;
  }

  const evRes = await pool.query<OwnedEventForSync>(
    `SELECT e.id, e.titulo, e.descripcion, e.lugar, e.starts_at, e.ends_at,
            e.zona_horaria, e.estado, e.provider, e.deleted_at
     FROM events e
     WHERE e.owner_id = $1
       AND (e.provider IS NULL OR e.provider <> $2)
       ${filterSql}
     ORDER BY e.starts_at ASC`,
    params
  );

  let sincronizados = 0;
  let errores = 0;

  for (const ev of evRes.rows) {
    const existingLink = await findCalendarLink(ev.id, userId, providerName);
    const shouldDeleteExternal = ev.deleted_at !== null || ev.estado === 'cancelado';

    if (shouldDeleteExternal) {
      if (!existingLink || existingLink.externalId.startsWith('pending:')) {
        if (existingLink) {
          await deleteCalendarLink(ev.id, userId, providerName);
        }
        continue;
      }

      try {
        await withRetry(() => provider.deleteEvent(connCtx, existingLink.externalId), {
          intentos: 3,
          baseMs: 500,
          sleep,
          onUnauthorized,
        });
        await deleteCalendarLink(ev.id, userId, providerName);
        sincronizados += 1;
      } catch (err) {
        errores += 1;
        await upsertCalendarLinkError({
          eventId: ev.id,
          userId,
          provider: providerName,
          externalIdFallback: existingLink.externalId,
          errorMessage: err instanceof Error ? err.message : 'Error al eliminar evento externo',
        });
      }
      continue;
    }

    const input: ExternalEventInput = {
      titulo: ev.titulo,
      descripcion: ev.descripcion,
      lugar: ev.lugar,
      startsAt: ev.starts_at.toISOString(),
      endsAt: ev.ends_at.toISOString(),
      zonaHoraria: ev.zona_horaria,
    };

    try {
      let external: ExternalEvent;
      const hasValidExternalLink =
        existingLink &&
        !existingLink.externalId.startsWith('pending:') &&
        !(provider.modo === 'real' && existingLink.externalId.startsWith('sb-exp-'));

      if (hasValidExternalLink) {
        try {
          external = await withRetry(
            () => provider.updateEvent(connCtx, existingLink.externalId, input),
            { intentos: 3, baseMs: 500, sleep, onUnauthorized }
          );
        } catch (updateErr) {
          if (
            updateErr instanceof ProviderHttpError &&
            (updateErr.status === 404 || updateErr.status === 410)
          ) {
            external = await withRetry(() => provider.createEvent(connCtx, input), {
              intentos: 3,
              baseMs: 500,
              sleep,
              onUnauthorized,
            });
          } else {
            throw updateErr;
          }
        }
      } else {
        external = await withRetry(() => provider.createEvent(connCtx, input), {
          intentos: 3,
          baseMs: 500,
          sleep,
          onUnauthorized,
        });
      }

      await upsertCalendarLinkOk({
        eventId: ev.id,
        userId,
        provider: providerName,
        externalId: external.externalId,
        etag: external.etag ?? null,
      });
      sincronizados += 1;
    } catch (err) {
      errores += 1;
      await upsertCalendarLinkError({
        eventId: ev.id,
        userId,
        provider: providerName,
        externalIdFallback: existingLink?.externalId ?? `pending:${providerName}:${ev.id}`,
        errorMessage: err instanceof Error ? err.message : 'Error de sincronización externa',
      });
    }
  }

  await touchConnectionLastSync(userId, providerName);

  if (errores > 0 && sincronizados === 0) {
    throw new CalendarUnavailableError(providerName);
  }

  return { sincronizados, errores };
}

export async function previewProviderEvents(
  userId: number,
  providerName: CalendarProviderName,
  desde: Date,
  hasta: Date,
  opts?: { sleep?: (ms: number) => Promise<void> }
): Promise<ExternalEvent[]> {
  const conn = await findConnection(userId, providerName);
  if (!conn) {
    throw new Error('No hay conexión activa para ese proveedor.');
  }
  const provider = resolveProviderForConnection(conn);
  const connCtx = buildConnectionContext(conn);
  const onUnauthorized = makeUnauthorizedRefresher(provider, connCtx);

  try {
    const items = await withRetry(() => provider.listEvents(connCtx, desde, hasta), {
      intentos: 3,
      baseMs: 500,
      sleep: opts?.sleep ?? customRetrySleepForTest,
      onUnauthorized,
    });
    return items.slice(0, 500);
  } catch {
    throw new CalendarUnavailableError(providerName);
  }
}

export async function importFromProvider(
  userId: number,
  providerName: CalendarProviderName,
  desde: Date,
  hasta: Date,
  opts?: { sleep?: (ms: number) => Promise<void> }
): Promise<{ creados: number; actualizados: number; omitidos: number; errores: number }> {
  const externalEvents = await previewProviderEvents(userId, providerName, desde, hasta, opts);
  const exportedIds = await listExportedExternalIds(userId, providerName);

  let creados = 0;
  let actualizados = 0;
  let omitidos = 0;
  let errores = 0;
  const seenExternalIds = new Set<string>();

  for (const ext of externalEvents) {
    if (!ext.externalId || seenExternalIds.has(ext.externalId) || exportedIds.has(ext.externalId)) {
      omitidos += 1;
      continue;
    }
    seenExternalIds.add(ext.externalId);

    if (new Date(ext.endsAt).getTime() <= new Date(ext.startsAt).getTime()) {
      errores += 1;
      continue;
    }

    try {
      const existing = await pool.query<{
        id: number;
        titulo: string;
        descripcion: string;
        lugar: string | null;
        starts_at: Date;
        ends_at: Date;
      }>(
        `SELECT id, titulo, descripcion, lugar, starts_at, ends_at
         FROM events
         WHERE owner_id = $1 AND provider = $2 AND external_id = $3 AND deleted_at IS NULL`,
        [userId, providerName, ext.externalId]
      );

      if (existing.rowCount === 0) {
        await pool.query(
          `INSERT INTO events (
            owner_id, titulo, descripcion, categoria, etiquetas,
            starts_at, ends_at, zona_horaria, lugar,
            estado, visibilidad, provider, external_id
          ) VALUES (
            $1, $2, $3, 'general', '{}',
            $4, $5, 'America/Santiago', $6,
            'publicado', 'privado', $7, $8
          )`,
          [
            userId,
            ext.titulo.slice(0, 120) || 'Evento importado',
            ext.descripcion.slice(0, 2000),
            ext.startsAt,
            ext.endsAt,
            ext.lugar ? ext.lugar.slice(0, 200) : null,
            providerName,
            ext.externalId.slice(0, 300),
          ]
        );
        creados += 1;
      } else {
        const cur = existing.rows[0];
        const changed =
          cur.titulo !== ext.titulo.slice(0, 120) ||
          cur.descripcion !== ext.descripcion.slice(0, 2000) ||
          cur.lugar !== (ext.lugar ? ext.lugar.slice(0, 200) : null) ||
          cur.starts_at.toISOString() !== new Date(ext.startsAt).toISOString() ||
          cur.ends_at.toISOString() !== new Date(ext.endsAt).toISOString();

        if (changed) {
          await pool.query(
            `UPDATE events
             SET titulo = $2, descripcion = $3, lugar = $4, starts_at = $5, ends_at = $6,
                 version = version + 1, updated_at = now()
             WHERE id = $1`,
            [
              cur.id,
              ext.titulo.slice(0, 120) || 'Evento importado',
              ext.descripcion.slice(0, 2000),
              ext.lugar ? ext.lugar.slice(0, 200) : null,
              ext.startsAt,
              ext.endsAt,
            ]
          );
          actualizados += 1;
        } else {
          omitidos += 1;
        }
      }
    } catch {
      errores += 1;
    }
  }

  await touchConnectionLastSync(userId, providerName);
  return { creados, actualizados, omitidos, errores };
}

export async function importFromIcsContent(
  userId: number,
  icsContent: string,
  defaultTimeZone = 'America/Santiago'
): Promise<{
  creados: number;
  actualizados: number;
  omitidos: number;
  errores: number;
  detallesOmitidos: Array<{ uid: string; motivo: string }>;
}> {
  const parsed = parseIcs(icsContent, defaultTimeZone);

  let creados = 0;
  let actualizados = 0;
  let omitidos = 0;
  let errores = 0;
  const detallesOmitidos: Array<{ uid: string; motivo: string }> = [];
  const seenUids = new Set<string>();

  for (const item of parsed) {
    if (seenUids.has(item.uid)) {
      omitidos += 1;
      detallesOmitidos.push({ uid: item.uid, motivo: 'UID repetido en el archivo' });
      continue;
    }
    seenUids.add(item.uid);

    if (item.hasRecurrence) {
      // Se importa la primera ocurrencia y se contabiliza la recurrencia no soportada en omitidos
      omitidos += 1;
      detallesOmitidos.push({ uid: item.uid, motivo: 'recurrencia no soportada' });
    }

    try {
      const existing = await pool.query<{
        id: number;
        titulo: string;
        descripcion: string;
        lugar: string | null;
        starts_at: Date;
        ends_at: Date;
      }>(
        `SELECT id, titulo, descripcion, lugar, starts_at, ends_at
         FROM events
         WHERE owner_id = $1 AND provider = 'ics' AND external_id = $2 AND deleted_at IS NULL`,
        [userId, item.uid]
      );

      if (existing.rowCount === 0) {
        await pool.query(
          `INSERT INTO events (
            owner_id, titulo, descripcion, categoria, etiquetas,
            starts_at, ends_at, zona_horaria, lugar,
            estado, visibilidad, provider, external_id
          ) VALUES (
            $1, $2, $3, 'general', '{}',
            $4, $5, $6, $7,
            'publicado', 'privado', 'ics', $8
          )`,
          [
            userId,
            item.titulo,
            item.descripcion,
            item.startsAt,
            item.endsAt,
            defaultTimeZone,
            item.lugar,
            item.uid,
          ]
        );
        creados += 1;
      } else {
        const cur = existing.rows[0];
        const changed =
          cur.titulo !== item.titulo ||
          cur.descripcion !== item.descripcion ||
          cur.lugar !== item.lugar ||
          cur.starts_at.toISOString() !== new Date(item.startsAt).toISOString() ||
          cur.ends_at.toISOString() !== new Date(item.endsAt).toISOString();

        if (changed) {
          await pool.query(
            `UPDATE events
             SET titulo = $2, descripcion = $3, lugar = $4, starts_at = $5, ends_at = $6,
                 version = version + 1, updated_at = now()
             WHERE id = $1`,
            [cur.id, item.titulo, item.descripcion, item.lugar, item.startsAt, item.endsAt]
          );
          actualizados += 1;
        } else if (!item.hasRecurrence) {
          omitidos += 1;
        }
      }
    } catch {
      errores += 1;
    }
  }

  return { creados, actualizados, omitidos, errores, detallesOmitidos };
}

// Cola en memoria no bloqueante para auto-sync premium
const pendingAutoSyncTasks = new Set<Promise<void>>();

export function enqueuePremiumAutoSync(userId: number, eventId: number): void {
  const task = (async () => {
    try {
      const user = await findUserById(userId);
      if (!user || user.plan !== 'premium') return;

      const connections = await listConnectionsByUser(userId);
      const activeAuto = connections.filter((c) => c.autoSync);
      for (const conn of activeAuto) {
        try {
          await syncEventsToProvider(userId, conn.provider, { eventIds: [eventId] });
        } catch {
          // El enlace ya quedó en estado 'error' para reintento en el planificador
        }
      }
    } catch {
      // No propagar errores de segundo plano
    }
  })();

  pendingAutoSyncTasks.add(task);
  void task.finally(() => {
    pendingAutoSyncTasks.delete(task);
  });
}

export async function flushPendingAutoSyncForTest(): Promise<void> {
  await Promise.allSettled(Array.from(pendingAutoSyncTasks));
}

export async function retryFailedCalendarLinks(): Promise<void> {
  const links = await listRetryableCalendarLinks();
  for (const link of links) {
    try {
      await syncEventsToProvider(link.userId, link.provider, { eventIds: [link.eventId] });
    } catch {
      // El contador intentos ya se incrementó hasta el tope de 5
    }
  }
}

registerSchedulerHook(retryFailedCalendarLinks);
