import { NextFunction, Request, Response } from 'express';
import { pool } from '../db/pool';
import {
  deleteConnection,
  findConnection,
  listConnectionsByUser,
  updateConnectionAutoSync,
  upsertConnection,
} from '../repository/calendarConnectionsRepository';
import {
  deleteCalendarLinksForConnection,
  deleteSandboxCalendarLinks,
} from '../repository/calendarLinksRepository';
import { getEventRemindersForUser } from '../repository/notificationsRepository';
import { getOrCreatePreferences } from '../repository/preferencesRepository';
import {
  CalendarUnavailableError,
  createOAuthState,
  importFromIcsContent,
  importFromProvider,
  isSafeOAuthReturnUrl,
  previewProviderEvents,
  syncEventsToProvider,
  verifyAndConsumeOAuthState,
} from '../services/calendar/calendarSync';
import { generateIcs, IcsExportEvent, IcsParseError } from '../services/calendar/ics';
import { getCalendarProvider } from '../services/calendar/registry';
import { seedSandboxEventsForUser } from '../services/calendar/sandboxProvider';
import { encryptToken } from '../services/calendar/tokenCrypto';
import type { CalendarProviderName } from '../services/calendar/types';
import type { EventStatus } from '../services/eventStatus';
import { getEffectiveLeadTimes } from '../services/reminderLeadTimes';
import { escapeHtml } from '../utils/html';

const MAX_IMPORT_RANGE_DAYS = 366;

function parseProviderParam(raw: unknown): CalendarProviderName | null {
  if (raw === 'google' || raw === 'outlook') return raw;
  return null;
}

function parseDateRange(
  desdeRaw: unknown,
  hastaRaw: unknown
): { desde: Date; hasta: Date } | { error: string } {
  if (typeof desdeRaw !== 'string' || typeof hastaRaw !== 'string') {
    return { error: 'Debes indicar fechas «desde» y «hasta» en formato ISO.' };
  }
  const desde = new Date(desdeRaw);
  const hasta = new Date(hastaRaw);
  if (Number.isNaN(desde.getTime()) || Number.isNaN(hasta.getTime())) {
    return { error: 'Las fechas «desde» y «hasta» no tienen un formato ISO válido.' };
  }
  if (hasta.getTime() <= desde.getTime()) {
    return { error: 'La fecha «hasta» debe ser posterior a «desde».' };
  }
  const diffDays = (hasta.getTime() - desde.getTime()) / (24 * 60 * 60 * 1000);
  if (diffDays > MAX_IMPORT_RANGE_DAYS) {
    return { error: 'El rango máximo permitido es de 366 días.' };
  }
  return { desde, hasta };
}

export async function listConnectionsHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const existing = await listConnectionsByUser(req.user!.id);
    const byProvider = new Map(existing.map((c) => [c.provider, c]));

    const providers: CalendarProviderName[] = ['google', 'outlook'];
    const connections = providers.map((name) => {
      const adapter = getCalendarProvider(name);
      const row = byProvider.get(name);
      return {
        provider: name,
        modo: row ? row.modo : adapter.modo,
        conectado: Boolean(row),
        cuenta: row?.cuenta ?? null,
        autoSync: row?.autoSync ?? false,
        ultimaSync: row?.lastSyncAt ? row.lastSyncAt.toISOString() : null,
      };
    });

    res.status(200).json({ connections });
  } catch (err) {
    next(err);
  }
}

export async function connectProviderHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const providerName = parseProviderParam(req.params.provider);
    if (!providerName) {
      res.status(400).json({ error: 'El proveedor debe ser «google» o «outlook».' });
      return;
    }

    const existing = await listConnectionsByUser(req.user!.id);
    const alreadyConnectedThis = existing.some((c) => c.provider === providerName);
    const hasOtherProvider = existing.some((c) => c.provider !== providerName);

    if (req.user!.plan !== 'premium' && !alreadyConnectedThis && hasOtherProvider) {
      res.status(403).json({
        error: 'Esta función es solo para el plan premium.',
        codigo: 'PREMIUM_REQUERIDO',
      });
      return;
    }

    const adapter = getCalendarProvider(providerName);
    if (adapter.modo === 'sandbox') {
      await upsertConnection({
        userId: req.user!.id,
        provider: providerName,
        modo: 'sandbox',
        cuenta: 'Modo demostración',
        accessTokenEnc: null,
        refreshTokenEnc: null,
        expiresAt: null,
      });
      await seedSandboxEventsForUser(req.user!.id, providerName);
      res.status(200).json({
        modo: 'sandbox',
        conectado: true,
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const safeReturnUrl = isSafeOAuthReturnUrl(body.returnUrl);
    const state = createOAuthState(req.user!.id, providerName, safeReturnUrl);
    const authUrl = adapter.getAuthUrl(state);
    res.status(200).json({
      modo: 'real',
      authUrl,
    });
  } catch (err) {
    next(err);
  }
}

export async function oauthCallbackHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const providerName = parseProviderParam(req.params.provider);
    if (!providerName) {
      res.status(400).json({ error: 'Proveedor de calendario inválido.' });
      return;
    }

    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
    const oauthErr = typeof req.query.error === 'string' ? req.query.error.trim() : '';

    if (oauthErr) {
      res
        .status(400)
        .set('Content-Type', 'text/html; charset=utf-8')
        .send(
          `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Error de conexión</title></head><body><h1>No se pudo conectar la cuenta</h1><p>Detalle: ${escapeHtml(oauthErr)}</p></body></html>`
        );
      return;
    }

    if (!code || !state) {
      res.status(400).json({ error: 'Faltan los parámetros code o state.' });
      return;
    }

    const verified = verifyAndConsumeOAuthState(state, providerName);
    if (!verified) {
      res.status(400).json({ error: 'Estado de autorización inválido, expirado o ya utilizado.' });
      return;
    }

    const adapter = getCalendarProvider(providerName);
    const tokens = await adapter.exchangeCode(code);

    await upsertConnection({
      userId: verified.userId,
      provider: providerName,
      modo: 'real',
      cuenta: tokens.cuenta ?? (providerName === 'google' ? 'Google Calendar' : 'Outlook Calendar'),
      accessTokenEnc: encryptToken(tokens.accessToken),
      refreshTokenEnc: tokens.refreshToken ? encryptToken(tokens.refreshToken) : null,
      expiresAt: tokens.expiresAt,
    });
    await deleteSandboxCalendarLinks(verified.userId, providerName);

    if (verified.returnUrl) {
      const target = new URL(verified.returnUrl);
      target.searchParams.set('connected', providerName);
      res.redirect(302, target.toString());
      return;
    }

    const providerLabel = providerName === 'google' ? 'Google Calendar' : 'Outlook Calendar';
    res
      .status(200)
      .set('Content-Type', 'text/html; charset=utf-8')
      .send(
        `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Cuenta conectada</title></head><body><h1>Cuenta conectada</h1><p>Cuenta conectada (${escapeHtml(providerLabel)}). Ya puedes volver a la aplicación.</p></body></html>`
      );
  } catch (err) {
    next(err);
  }
}

export async function disconnectProviderHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const providerName = parseProviderParam(req.params.provider);
    if (!providerName) {
      res.status(400).json({ error: 'Proveedor de calendario inválido.' });
      return;
    }

    await deleteConnection(req.user!.id, providerName);
    await deleteCalendarLinksForConnection(req.user!.id, providerName);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

export async function patchProviderHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const providerName = parseProviderParam(req.params.provider);
    if (!providerName) {
      res.status(400).json({ error: 'Proveedor de calendario inválido.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.autoSync !== 'boolean') {
      res.status(400).json({ error: 'El campo autoSync debe ser verdadero o falso.' });
      return;
    }

    if (body.autoSync && req.user!.plan !== 'premium') {
      res.status(403).json({
        error: 'Esta función es solo para el plan premium.',
        codigo: 'PREMIUM_REQUERIDO',
      });
      return;
    }

    const updated = await updateConnectionAutoSync(req.user!.id, providerName, body.autoSync);
    if (!updated) {
      res.status(404).json({ error: 'Ese calendario no está conectado.' });
      return;
    }

    res.status(200).json({
      connection: {
        provider: updated.provider,
        modo: updated.modo,
        conectado: true,
        autoSync: updated.autoSync,
        ultimaSync: updated.lastSyncAt ? updated.lastSyncAt.toISOString() : null,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function syncProviderHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const providerName = parseProviderParam(req.params.provider);
    if (!providerName) {
      res.status(400).json({ error: 'Proveedor de calendario inválido.' });
      return;
    }

    const conn = await findConnection(req.user!.id, providerName);
    if (!conn) {
      res.status(404).json({ error: 'Ese calendario no está conectado.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    let eventIds: number[] | undefined;
    if (body.eventIds !== undefined) {
      if (
        !Array.isArray(body.eventIds) ||
        !body.eventIds.every((id) => typeof id === 'number' && Number.isInteger(id) && id > 0)
      ) {
        res.status(400).json({ error: 'El campo eventIds debe ser una lista de enteros positivos.' });
        return;
      }
      eventIds = body.eventIds;
    }

    const result = await syncEventsToProvider(req.user!.id, providerName, { eventIds });
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof CalendarUnavailableError) {
      res.status(502).json({
        error: err.message,
        codigo: 'PROVEEDOR_NO_DISPONIBLE',
      });
      return;
    }
    next(err);
  }
}

export async function previewProviderEventsHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const providerName = parseProviderParam(req.params.provider);
    if (!providerName) {
      res.status(400).json({ error: 'Proveedor de calendario inválido.' });
      return;
    }

    const conn = await findConnection(req.user!.id, providerName);
    if (!conn) {
      res.status(404).json({ error: 'Ese calendario no está conectado.' });
      return;
    }

    const range = parseDateRange(req.query.desde, req.query.hasta);
    if ('error' in range) {
      res.status(400).json({ error: range.error });
      return;
    }

    const items = await previewProviderEvents(req.user!.id, providerName, range.desde, range.hasta);
    res.status(200).json({ items });
  } catch (err) {
    if (err instanceof CalendarUnavailableError) {
      res.status(502).json({
        error: err.message,
        codigo: 'PROVEEDOR_NO_DISPONIBLE',
      });
      return;
    }
    next(err);
  }
}

export async function importProviderHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const providerName = parseProviderParam(req.params.provider);
    if (!providerName) {
      res.status(400).json({ error: 'Proveedor de calendario inválido.' });
      return;
    }

    const conn = await findConnection(req.user!.id, providerName);
    if (!conn) {
      res.status(404).json({ error: 'Ese calendario no está conectado.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const range = parseDateRange(body.desde, body.hasta);
    if ('error' in range) {
      res.status(400).json({ error: range.error });
      return;
    }

    const result = await importFromProvider(req.user!.id, providerName, range.desde, range.hasta);
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof CalendarUnavailableError) {
      res.status(502).json({
        error: err.message,
        codigo: 'PROVEEDOR_NO_DISPONIBLE',
      });
      return;
    }
    next(err);
  }
}

export async function importIcsHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const content = typeof req.body === 'string' ? req.body : '';
    if (!content.trim()) {
      res.status(400).json({ error: 'Debes enviar el contenido de un archivo .ics válido.' });
      return;
    }

    const prefs = await getOrCreatePreferences(req.user!.id);
    const result = await importFromIcsContent(req.user!.id, content, prefs.zonaHoraria);
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof IcsParseError) {
      res.status(400).json({ error: err.message });
      return;
    }
    next(err);
  }
}

export async function exportAllIcsHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rows = await pool.query<{
      id: number;
      titulo: string;
      descripcion: string;
      categoria: string;
      starts_at: Date;
      ends_at: Date;
      lugar: string | null;
      latitude: number | null;
      longitude: number | null;
      estado: EventStatus;
      external_id: string | null;
      provider: string | null;
    }>(
      `SELECT id, titulo, descripcion, categoria, starts_at, ends_at,
              lugar, latitude, longitude, estado, external_id, provider
       FROM events
       WHERE owner_id = $1 AND deleted_at IS NULL
       ORDER BY starts_at ASC`,
      [req.user!.id]
    );

    const prefs = await getOrCreatePreferences(req.user!.id);
    const remindersMap = new Map<number, number[]>();
    const exportList: IcsExportEvent[] = [];

    for (const r of rows.rows) {
      exportList.push({
        id: r.id,
        titulo: r.titulo,
        descripcion: r.descripcion,
        categoria: r.categoria,
        startsAt: r.starts_at.toISOString(),
        endsAt: r.ends_at.toISOString(),
        lugar: r.lugar,
        latitude: r.latitude,
        longitude: r.longitude,
        estado: r.estado,
        externalId: r.external_id,
        provider: r.provider,
      });
      const custom = await getEventRemindersForUser(r.id, req.user!.id);
      remindersMap.set(r.id, getEffectiveLeadTimes(custom ?? prefs.recordatoriosMin, req.user!.plan));
    }

    const ics = generateIcs(exportList, remindersMap);
    res
      .status(200)
      .set('Content-Type', 'text/calendar; charset=utf-8')
      .set('Content-Disposition', 'attachment; filename="mis-eventos.ics"')
      .send(ics);
  } catch (err) {
    next(err);
  }
}
