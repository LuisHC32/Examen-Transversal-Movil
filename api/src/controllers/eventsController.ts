import { NextFunction, Request, Response } from 'express';
import {
  changeEventStatus,
  createEvent,
  CreateEventInput,
  EventCategory,
  EventScope,
  EventVisibility,
  findEventByIdForUser,
  getChangesSince,
  listEvents,
  softDeleteEvent,
  updateEvent,
  UpdateEventInput,
} from '../repository/eventsRepository';
import { getEventRemindersForUser } from '../repository/notificationsRepository';
import { getOrCreatePreferences } from '../repository/preferencesRepository';
import { enqueuePremiumAutoSync } from '../services/calendar/calendarSync';
import { generateIcs } from '../services/calendar/ics';
import { EventStatus, isValidEventStatus } from '../services/eventStatus';
import {
  notifyEventScheduleChange,
  notifyEventStatusChange,
} from '../services/notificationDispatcher';
import { publishEventChange } from '../services/realtime/hub';
import { getEventRecommendations } from '../services/recommendations';
import { getEffectiveLeadTimes } from '../services/reminderLeadTimes';

const POSITIVE_INT_RE = /^[1-9]\d*$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const VALID_CATEGORIES: ReadonlySet<string> = new Set([
  'general',
  'musica',
  'deporte',
  'cultura',
  'negocios',
  'educacion',
  'comunidad',
  'otro',
]);
const VALID_VISIBILITIES: ReadonlySet<string> = new Set(['privado', 'publico']);
const VALID_SCOPES: ReadonlySet<string> = new Set(['mios', 'asistire', 'explorar']);

const MAX_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

export function parsePositiveId(raw: unknown): number | null {
  if (typeof raw !== 'string' || !POSITIVE_INT_RE.test(raw)) {
    return null;
  }
  const num = Number(raw);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function readTitulo(value: unknown): { value: string } | { error: string } {
  if (typeof value !== 'string') {
    return { error: 'El título es obligatorio.' };
  }
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 120) {
    return { error: 'El título debe tener entre 1 y 120 caracteres.' };
  }
  return { value: trimmed };
}

function readDescripcion(value: unknown): { value: string } | { error: string } {
  if (value === undefined || value === null) {
    return { value: '' };
  }
  if (typeof value !== 'string') {
    return { error: 'La descripción debe ser texto.' };
  }
  if (value.length > 2000) {
    return { error: 'La descripción no puede superar los 2000 caracteres.' };
  }
  return { value };
}

function readCategoria(value: unknown): { value: EventCategory } | { error: string } {
  if (value === undefined || value === null || value === '') {
    return { value: 'general' };
  }
  if (typeof value !== 'string' || !VALID_CATEGORIES.has(value)) {
    return { error: 'La categoría indicada no es válida.' };
  }
  return { value: value as EventCategory };
}

function readEtiquetas(value: unknown): { value: string[] } | { error: string } {
  if (value === undefined || value === null) {
    return { value: [] };
  }
  if (!Array.isArray(value)) {
    return { error: 'Las etiquetas deben enviarse como una lista de textos.' };
  }
  if (value.length > 8) {
    return { error: 'Puedes agregar un máximo de 8 etiquetas.' };
  }
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') {
      return { error: 'Cada etiqueta debe ser un texto.' };
    }
    if (item !== item.trim() || item.length < 1 || item.length > 30) {
      return {
        error: 'Cada etiqueta debe tener entre 1 y 30 caracteres y sin espacios al borde.',
      };
    }
    result.push(item);
  }
  return { value: result };
}

function readIsoDate(value: unknown, label: string): { value: string } | { error: string } {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return { error: `La fecha de ${label} es obligatoria.` };
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return { error: `La fecha de ${label} no tiene un formato ISO válido.` };
  }
  return { value: date.toISOString() };
}

function readZonaHoraria(value: unknown): { value: string } | { error: string } {
  if (value === undefined || value === null || value === '') {
    return { value: 'America/Santiago' };
  }
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 60) {
    return { error: 'La zona horaria no es válida.' };
  }
  const tz = value.trim();
  if (!isValidTimeZone(tz)) {
    return { error: 'La zona horaria debe ser una zona IANA válida.' };
  }
  return { value: tz };
}

function readLugar(value: unknown): { value: string | null } | { error: string } {
  if (value === undefined || value === null || value === '') {
    return { value: null };
  }
  if (typeof value !== 'string') {
    return { error: 'El lugar debe ser texto.' };
  }
  const trimmed = value.trim();
  if (trimmed.length > 200) {
    return { error: 'El lugar no puede superar los 200 caracteres.' };
  }
  return { value: trimmed.length > 0 ? trimmed : null };
}

function readCoords(
  lat: unknown,
  lon: unknown
): { value: { latitude: number | null; longitude: number | null } } | { error: string } {
  const latEmpty = lat === undefined || lat === null;
  const lonEmpty = lon === undefined || lon === null;

  if (latEmpty && lonEmpty) {
    return { value: { latitude: null, longitude: null } };
  }
  if (latEmpty !== lonEmpty) {
    return { error: 'Las coordenadas de latitud y longitud deben enviarse en pareja.' };
  }
  if (typeof lat !== 'number' || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    return { error: 'La latitud debe ser un número entre -90 y 90.' };
  }
  if (typeof lon !== 'number' || !Number.isFinite(lon) || lon < -180 || lon > 180) {
    return { error: 'La longitud debe ser un número entre -180 y 180.' };
  }
  return { value: { latitude: lat, longitude: lon } };
}

function readVisibilidad(value: unknown): { value: EventVisibility } | { error: string } {
  if (value === undefined || value === null || value === '') {
    return { value: 'privado' };
  }
  if (typeof value !== 'string' || !VALID_VISIBILITIES.has(value)) {
    return { error: 'La visibilidad debe ser «privado» o «publico».' };
  }
  return { value: value as EventVisibility };
}

function readCupo(value: unknown): { value: number | null } | { error: string } {
  if (value === undefined || value === null || value === '') {
    return { value: null };
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 100000) {
    return { error: 'El cupo debe ser un número entero entre 1 y 100000.' };
  }
  return { value };
}

function readClientId(value: unknown): { value: string | null } | { error: string } {
  if (value === undefined || value === null || value === '') {
    return { value: null };
  }
  if (typeof value !== 'string' || !UUID_RE.test(value)) {
    return { error: 'El campo clientId debe ser un UUID válido.' };
  }
  return { value: value.toLowerCase() };
}

export async function listEventsHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = req.query as Record<string, unknown>;

    let ambito: EventScope = 'mios';
    if (query.ambito !== undefined && query.ambito !== '') {
      if (typeof query.ambito !== 'string' || !VALID_SCOPES.has(query.ambito)) {
        res.status(400).json({ error: 'El ámbito indicado no es válido.' });
        return;
      }
      ambito = query.ambito as EventScope;
    }

    let estado: EventStatus | undefined;
    if (query.estado !== undefined && query.estado !== '') {
      if (!isValidEventStatus(query.estado)) {
        res.status(400).json({ error: 'El estado indicado no es válido.' });
        return;
      }
      estado = query.estado;
    }

    let categoria: EventCategory | undefined;
    if (query.categoria !== undefined && query.categoria !== '') {
      if (typeof query.categoria !== 'string' || !VALID_CATEGORIES.has(query.categoria)) {
        res.status(400).json({ error: 'La categoría indicada no es válida.' });
        return;
      }
      categoria = query.categoria as EventCategory;
    }

    let etiqueta: string | undefined;
    if (query.etiqueta !== undefined && query.etiqueta !== '') {
      if (typeof query.etiqueta !== 'string' || query.etiqueta.length > 30) {
        res.status(400).json({ error: 'La etiqueta de filtro no es válida.' });
        return;
      }
      etiqueta = query.etiqueta.trim();
    }

    let q: string | undefined;
    if (query.q !== undefined && query.q !== '') {
      if (typeof query.q !== 'string' || query.q.length > 120) {
        res.status(400).json({ error: 'El texto de búsqueda no es válido.' });
        return;
      }
      q = query.q.trim();
    }

    let desde: string | undefined;
    if (query.desde !== undefined && query.desde !== '') {
      const parsed = readIsoDate(query.desde, 'inicio del filtro');
      if ('error' in parsed) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      desde = parsed.value;
    }

    let hasta: string | undefined;
    if (query.hasta !== undefined && query.hasta !== '') {
      const parsed = readIsoDate(query.hasta, 'término del filtro');
      if ('error' in parsed) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      hasta = parsed.value;
    }

    let page = 1;
    if (query.page !== undefined && query.page !== '') {
      const parsedPage = parsePositiveId(String(query.page));
      if (!parsedPage) {
        res.status(400).json({ error: 'El parámetro page debe ser un entero positivo.' });
        return;
      }
      page = parsedPage;
    }

    let limit = 20;
    if (query.limit !== undefined && query.limit !== '') {
      const parsedLimit = parsePositiveId(String(query.limit));
      if (!parsedLimit || parsedLimit > 50) {
        res.status(400).json({ error: 'El parámetro limit debe ser un entero entre 1 y 50.' });
        return;
      }
      limit = parsedLimit;
    }

    const data = await listEvents(req.user!.id, {
      ambito,
      estado,
      categoria,
      etiqueta,
      q,
      desde,
      hasta,
      page,
      limit,
    });

    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
}

export async function createEventHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;

    const tituloRes = readTitulo(body.titulo);
    if ('error' in tituloRes) {
      res.status(400).json({ error: tituloRes.error });
      return;
    }
    const descripcionRes = readDescripcion(body.descripcion);
    if ('error' in descripcionRes) {
      res.status(400).json({ error: descripcionRes.error });
      return;
    }
    const categoriaRes = readCategoria(body.categoria);
    if ('error' in categoriaRes) {
      res.status(400).json({ error: categoriaRes.error });
      return;
    }
    const etiquetasRes = readEtiquetas(body.etiquetas);
    if ('error' in etiquetasRes) {
      res.status(400).json({ error: etiquetasRes.error });
      return;
    }
    const startsRes = readIsoDate(body.startsAt, 'inicio');
    if ('error' in startsRes) {
      res.status(400).json({ error: startsRes.error });
      return;
    }
    const endsRes = readIsoDate(body.endsAt, 'término');
    if ('error' in endsRes) {
      res.status(400).json({ error: endsRes.error });
      return;
    }

    const startMs = new Date(startsRes.value).getTime();
    const endMs = new Date(endsRes.value).getTime();
    if (endMs <= startMs) {
      res.status(400).json({
        error: 'La fecha de término debe ser posterior a la fecha de inicio.',
      });
      return;
    }
    if (endMs - startMs > MAX_DURATION_MS) {
      res.status(400).json({
        error: 'La duración del evento no puede superar los 30 días.',
      });
      return;
    }

    const zonaRes = readZonaHoraria(body.zonaHoraria);
    if ('error' in zonaRes) {
      res.status(400).json({ error: zonaRes.error });
      return;
    }
    const lugarRes = readLugar(body.lugar);
    if ('error' in lugarRes) {
      res.status(400).json({ error: lugarRes.error });
      return;
    }
    const coordsRes = readCoords(body.latitude, body.longitude);
    if ('error' in coordsRes) {
      res.status(400).json({ error: coordsRes.error });
      return;
    }
    const visRes = readVisibilidad(body.visibilidad);
    if ('error' in visRes) {
      res.status(400).json({ error: visRes.error });
      return;
    }
    const cupoRes = readCupo(body.cupo);
    if ('error' in cupoRes) {
      res.status(400).json({ error: cupoRes.error });
      return;
    }
    const clientIdRes = readClientId(body.clientId);
    if ('error' in clientIdRes) {
      res.status(400).json({ error: clientIdRes.error });
      return;
    }

    const input: CreateEventInput = {
      clientId: clientIdRes.value,
      titulo: tituloRes.value,
      descripcion: descripcionRes.value,
      categoria: categoriaRes.value,
      etiquetas: etiquetasRes.value,
      startsAt: startsRes.value,
      endsAt: endsRes.value,
      zonaHoraria: zonaRes.value,
      lugar: lugarRes.value,
      latitude: coordsRes.value.latitude,
      longitude: coordsRes.value.longitude,
      visibilidad: visRes.value,
      cupo: cupoRes.value,
    };

    const { event, created } = await createEvent(req.user!.id, input);
    if (created) {
      await publishEventChange('event.created', event, req.user!.id);
      enqueuePremiumAutoSync(req.user!.id, event.id);
    }
    res.status(201).json({ event });
  } catch (err) {
    next(err);
  }
}

export async function getEventHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identificador de evento inválido.' });
      return;
    }

    const event = await findEventByIdForUser(id, req.user!.id);
    if (!event) {
      res.status(404).json({ error: 'Evento no encontrado.' });
      return;
    }

    res.status(200).json({ event });
  } catch (err) {
    next(err);
  }
}

export async function updateEventHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identificador de evento inválido.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.estado !== undefined) {
      res.status(400).json({
        error: 'El estado no se edita directamente; usa el cambio de estado del evento.',
      });
      return;
    }

    let baseVersion: number | undefined;
    if (body.baseVersion !== undefined && body.baseVersion !== null) {
      if (
        typeof body.baseVersion !== 'number' ||
        !Number.isInteger(body.baseVersion) ||
        body.baseVersion < 1
      ) {
        res.status(400).json({ error: 'El campo baseVersion debe ser un entero positivo.' });
        return;
      }
      baseVersion = body.baseVersion;
    }

    const isPut = req.method === 'PUT';
    const patch: UpdateEventInput = {};

    if (isPut || body.titulo !== undefined) {
      const r = readTitulo(body.titulo);
      if ('error' in r) {
        res.status(400).json({ error: r.error });
        return;
      }
      patch.titulo = r.value;
    }

    if (isPut || body.descripcion !== undefined) {
      const r = readDescripcion(body.descripcion);
      if ('error' in r) {
        res.status(400).json({ error: r.error });
        return;
      }
      patch.descripcion = r.value;
    }

    if (isPut || body.categoria !== undefined) {
      const r = readCategoria(body.categoria);
      if ('error' in r) {
        res.status(400).json({ error: r.error });
        return;
      }
      patch.categoria = r.value;
    }

    if (isPut || body.etiquetas !== undefined) {
      const r = readEtiquetas(body.etiquetas);
      if ('error' in r) {
        res.status(400).json({ error: r.error });
        return;
      }
      patch.etiquetas = r.value;
    }

    if (isPut || body.startsAt !== undefined) {
      const r = readIsoDate(body.startsAt, 'inicio');
      if ('error' in r) {
        res.status(400).json({ error: r.error });
        return;
      }
      patch.startsAt = r.value;
    }

    if (isPut || body.endsAt !== undefined) {
      const r = readIsoDate(body.endsAt, 'término');
      if ('error' in r) {
        res.status(400).json({ error: r.error });
        return;
      }
      patch.endsAt = r.value;
    }

    if (isPut || body.zonaHoraria !== undefined) {
      const r = readZonaHoraria(body.zonaHoraria);
      if ('error' in r) {
        res.status(400).json({ error: r.error });
        return;
      }
      patch.zonaHoraria = r.value;
    }

    if (isPut || body.lugar !== undefined) {
      const r = readLugar(body.lugar);
      if ('error' in r) {
        res.status(400).json({ error: r.error });
        return;
      }
      patch.lugar = r.value;
    }

    if (isPut || body.latitude !== undefined || body.longitude !== undefined) {
      const r = readCoords(body.latitude, body.longitude);
      if ('error' in r) {
        res.status(400).json({ error: r.error });
        return;
      }
      patch.latitude = r.value.latitude;
      patch.longitude = r.value.longitude;
    }

    if (isPut || body.visibilidad !== undefined) {
      const r = readVisibilidad(body.visibilidad);
      if ('error' in r) {
        res.status(400).json({ error: r.error });
        return;
      }
      patch.visibilidad = r.value;
    }

    if (isPut || body.cupo !== undefined) {
      const r = readCupo(body.cupo);
      if ('error' in r) {
        res.status(400).json({ error: r.error });
        return;
      }
      patch.cupo = r.value;
    }

    const result = await updateEvent(id, req.user!.id, patch, baseVersion);

    if (result.status === 'not_found') {
      res.status(404).json({ error: 'Evento no encontrado.' });
      return;
    }
    if (result.status === 'final_readonly') {
      res.status(409).json({
        error: 'El evento está en un estado final y no se puede editar.',
        codigo: 'EVENTO_SOLO_LECTURA',
      });
      return;
    }
    if (result.status === 'version_conflict') {
      res.status(409).json({
        error: 'El evento cambió en otro dispositivo; se encontró una versión más reciente.',
        codigo: 'CONFLICTO_VERSION',
        actual: result.actual,
      });
      return;
    }
    if (result.status === 'invalid_dates') {
      res.status(400).json({ error: result.error });
      return;
    }

    await publishEventChange('event.updated', result.event, req.user!.id, {
      previousVisibility: result.previousVisibility,
    });
    if (result.scheduleChanged) {
      await notifyEventScheduleChange(result.event, req.user!.id);
    }
    enqueuePremiumAutoSync(req.user!.id, result.event.id);
    res.status(200).json({ event: result.event });
  } catch (err) {
    next(err);
  }
}

export async function deleteEventHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identificador de evento inválido.' });
      return;
    }

    const deleted = await softDeleteEvent(id, req.user!.id);
    if (!deleted) {
      res.status(404).json({ error: 'Evento no encontrado.' });
      return;
    }

    await publishEventChange('event.deleted', deleted, req.user!.id);
    enqueuePremiumAutoSync(req.user!.id, deleted.id);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

export async function changeStatusHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identificador de evento inválido.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!isValidEventStatus(body.estado)) {
      res.status(400).json({ error: 'El estado indicado no es válido.' });
      return;
    }

    const result = await changeEventStatus(id, req.user!.id, body.estado);
    if (result.status === 'not_found') {
      res.status(404).json({ error: 'Evento no encontrado.' });
      return;
    }
    if (result.status === 'invalid_transition') {
      res.status(409).json({
        error: result.reason ?? `No se puede pasar de «${result.from}» a «${result.to}»`,
        codigo: 'TRANSICION_INVALIDA',
      });
      return;
    }
    if (result.status === 'has_confirmed_attendees') {
      res.status(409).json({
        error: 'No se puede volver a borrador porque ya hay asistentes confirmados.',
        codigo: 'TIENE_ASISTENTES',
      });
      return;
    }

    await publishEventChange('event.status_changed', result.event, req.user!.id, {
      previousStatus: result.previousStatus,
    });
    await notifyEventStatusChange(result.event, req.user!.id);
    enqueuePremiumAutoSync(req.user!.id, result.event.id);
    res.status(200).json({ event: result.event });
  } catch (err) {
    next(err);
  }
}

export async function getChangesHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const sinceRaw = req.query.since;
    let sinceIso = new Date(0).toISOString();

    if (sinceRaw !== undefined && sinceRaw !== '') {
      if (typeof sinceRaw !== 'string') {
        res.status(400).json({ error: 'El parámetro since debe ser una fecha ISO válida.' });
        return;
      }
      const parsed = new Date(sinceRaw);
      if (Number.isNaN(parsed.getTime())) {
        res.status(400).json({ error: 'El parámetro since debe ser una fecha ISO válida.' });
        return;
      }
      sinceIso = parsed.toISOString();
    }

    const payload = await getChangesSince(req.user!.id, sinceIso);
    res.status(200).json(payload);
  } catch (err) {
    next(err);
  }
}

export async function exportEventIcsHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identificador de evento inválido.' });
      return;
    }

    const ev = await findEventByIdForUser(id, req.user!.id);
    if (!ev) {
      res.status(404).json({ error: 'Evento no encontrado.' });
      return;
    }

    const [custom, prefs] = await Promise.all([
      getEventRemindersForUser(ev.id, req.user!.id),
      getOrCreatePreferences(req.user!.id),
    ]);
    const remindersMap = new Map<number, number[]>();
    const rawMin = custom ?? prefs.recordatoriosMin;
    remindersMap.set(ev.id, getEffectiveLeadTimes(rawMin, req.user!.plan));

    const ics = generateIcs([ev], remindersMap);
    res
      .status(200)
      .set('Content-Type', 'text/calendar; charset=utf-8')
      .set('Content-Disposition', `attachment; filename="evento-${ev.id}.ics"`)
      .send(ics);
  } catch (err) {
    next(err);
  }
}

export async function getRecommendationsHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identificador de evento inválido.' });
      return;
    }

    const ev = await findEventByIdForUser(id, req.user!.id);
    if (!ev) {
      res.status(404).json({ error: 'Evento no encontrado.' });
      return;
    }

    const result = await getEventRecommendations(ev, req.user!.plan);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
