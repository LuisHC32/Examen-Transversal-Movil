import { pool } from '../db/pool';
import {
  canTransition,
  EventStatus,
  getTimeTransitionBlockReason,
  isFinalStatus,
} from '../services/eventStatus';

export type EventCategory =
  | 'general'
  | 'musica'
  | 'deporte'
  | 'cultura'
  | 'negocios'
  | 'educacion'
  | 'comunidad'
  | 'otro';

export type EventVisibility = 'privado' | 'publico';
export type AttendanceStatus = 'asistire' | 'quizas' | 'no_asistire';
export type EventScope = 'mios' | 'asistire' | 'explorar';

export interface EventRecord {
  id: number;
  ownerId: number;
  clientId: string | null;
  titulo: string;
  descripcion: string;
  categoria: EventCategory;
  etiquetas: string[];
  startsAt: string;
  endsAt: string;
  zonaHoraria: string;
  lugar: string | null;
  latitude: number | null;
  longitude: number | null;
  estado: EventStatus;
  visibilidad: EventVisibility;
  cupo: number | null;
  provider: 'google' | 'outlook' | 'ics' | null;
  externalId: string | null;
  version: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  miAsistencia: AttendanceStatus | null;
  asistentesConfirmados: number;
}

export interface CreateEventInput {
  clientId?: string | null;
  titulo: string;
  descripcion: string;
  categoria: EventCategory;
  etiquetas: string[];
  startsAt: string;
  endsAt: string;
  zonaHoraria: string;
  lugar: string | null;
  latitude: number | null;
  longitude: number | null;
  visibilidad: EventVisibility;
  cupo: number | null;
}

export interface UpdateEventInput {
  titulo?: string;
  descripcion?: string;
  categoria?: EventCategory;
  etiquetas?: string[];
  startsAt?: string;
  endsAt?: string;
  zonaHoraria?: string;
  lugar?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  visibilidad?: EventVisibility;
  cupo?: number | null;
}

export interface ListEventsFilters {
  ambito: EventScope;
  estado?: EventStatus;
  categoria?: EventCategory;
  etiqueta?: string;
  q?: string;
  desde?: string;
  hasta?: string;
  page: number;
  limit: number;
}

interface RawEventRow {
  id: number;
  owner_id: number;
  client_id: string | null;
  titulo: string;
  descripcion: string;
  categoria: EventCategory;
  etiquetas: string[];
  starts_at: Date;
  ends_at: Date;
  zona_horaria: string;
  lugar: string | null;
  latitude: number | null;
  longitude: number | null;
  estado: EventStatus;
  visibilidad: EventVisibility;
  cupo: number | null;
  provider: 'google' | 'outlook' | 'ics' | null;
  external_id: string | null;
  version: number;
  deleted_at: Date | null;
  created_at: Date;
  updated_at: Date;
  mi_asistencia?: AttendanceStatus | null;
  asistentes_confirmados?: string | number;
}

function mapEvent(row: RawEventRow): EventRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    clientId: row.client_id,
    titulo: row.titulo,
    descripcion: row.descripcion,
    categoria: row.categoria,
    etiquetas: row.etiquetas ?? [],
    startsAt: row.starts_at.toISOString(),
    endsAt: row.ends_at.toISOString(),
    zonaHoraria: row.zona_horaria,
    lugar: row.lugar,
    latitude: row.latitude,
    longitude: row.longitude,
    estado: row.estado,
    visibilidad: row.visibilidad,
    cupo: row.cupo,
    provider: row.provider,
    externalId: row.external_id,
    version: row.version,
    deletedAt: row.deleted_at ? row.deleted_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    miAsistencia: row.mi_asistencia ?? null,
    asistentesConfirmados: Number(row.asistentes_confirmados ?? 0),
  };
}

const EVENT_SELECT_WITH_META = `
  e.id, e.owner_id, e.client_id, e.titulo, e.descripcion, e.categoria, e.etiquetas,
  e.starts_at, e.ends_at, e.zona_horaria, e.lugar, e.latitude, e.longitude,
  e.estado, e.visibilidad, e.cupo, e.provider, e.external_id, e.version,
  e.deleted_at, e.created_at, e.updated_at,
  (SELECT a.estado FROM attendances a WHERE a.event_id = e.id AND a.user_id = $1) AS mi_asistencia,
  (SELECT COUNT(*)::int FROM attendances a WHERE a.event_id = e.id AND a.estado = 'asistire') AS asistentes_confirmados
`;

export async function createEvent(
  ownerId: number,
  input: CreateEventInput
): Promise<{ event: EventRecord; created: boolean }> {
  if (input.clientId) {
    const existing = await pool.query<RawEventRow>(
      `SELECT ${EVENT_SELECT_WITH_META}
       FROM events e
       WHERE e.owner_id = $1 AND e.client_id = $2`,
      [ownerId, input.clientId]
    );
    if (existing.rowCount && existing.rowCount > 0) {
      return { event: mapEvent(existing.rows[0]), created: false };
    }
  }

  const res = await pool.query<RawEventRow>(
    `INSERT INTO events (
      owner_id, client_id, titulo, descripcion, categoria, etiquetas,
      starts_at, ends_at, zona_horaria, lugar, latitude, longitude,
      estado, visibilidad, cupo
    ) VALUES (
      $1, $2, $3, $4, $5, $6,
      $7, $8, $9, $10, $11, $12,
      'borrador', $13, $14
    )
    RETURNING
      id, owner_id, client_id, titulo, descripcion, categoria, etiquetas,
      starts_at, ends_at, zona_horaria, lugar, latitude, longitude,
      estado, visibilidad, cupo, provider, external_id, version,
      deleted_at, created_at, updated_at,
      NULL::varchar AS mi_asistencia,
      0::int AS asistentes_confirmados`,
    [
      ownerId,
      input.clientId ?? null,
      input.titulo,
      input.descripcion,
      input.categoria,
      input.etiquetas,
      input.startsAt,
      input.endsAt,
      input.zonaHoraria,
      input.lugar,
      input.latitude,
      input.longitude,
      input.visibilidad,
      input.cupo,
    ]
  );

  return { event: mapEvent(res.rows[0]), created: true };
}

export async function findEventByIdForUser(
  eventId: number,
  userId: number
): Promise<EventRecord | null> {
  const res = await pool.query<RawEventRow>(
    `SELECT ${EVENT_SELECT_WITH_META}
     FROM events e
     WHERE e.id = $2
       AND e.deleted_at IS NULL
       AND (
         e.owner_id = $1
         OR (e.visibilidad = 'publico' AND e.estado IN ('publicado', 'en_curso', 'suspendido', 'finalizado'))
         OR (
           e.visibilidad = 'publico'
           AND e.estado = 'cancelado'
           AND EXISTS (SELECT 1 FROM attendances a WHERE a.event_id = e.id AND a.user_id = $1)
         )
       )`,
    [userId, eventId]
  );
  if (res.rowCount === 0) return null;
  return mapEvent(res.rows[0]);
}

export async function findOwnedEventById(
  eventId: number,
  ownerId: number
): Promise<EventRecord | null> {
  const res = await pool.query<RawEventRow>(
    `SELECT ${EVENT_SELECT_WITH_META}
     FROM events e
     WHERE e.id = $2 AND e.owner_id = $1 AND e.deleted_at IS NULL`,
    [ownerId, eventId]
  );
  if (res.rowCount === 0) return null;
  return mapEvent(res.rows[0]);
}

export async function listEvents(
  userId: number,
  filters: ListEventsFilters
): Promise<{ items: EventRecord[]; total: number; page: number; limit: number }> {
  const buildFilterClause = (baseParams: unknown[]): { whereClause: string; params: unknown[] } => {
    const conditions: string[] = ['e.deleted_at IS NULL'];
    const params: unknown[] = [...baseParams];

    if (filters.ambito === 'mios') {
      conditions.push('e.owner_id = $1');
    } else if (filters.ambito === 'asistire') {
      conditions.push(
        `EXISTS (
          SELECT 1 FROM attendances a
          WHERE a.event_id = e.id AND a.user_id = $1 AND a.estado IN ('asistire', 'quizas')
        )`
      );
      conditions.push(
        `(e.owner_id = $1 OR (e.visibilidad = 'publico' AND e.estado IN ('publicado', 'en_curso', 'suspendido', 'cancelado', 'finalizado')))`
      );
    } else if (filters.ambito === 'explorar') {
      conditions.push(`e.visibilidad = 'publico'`);
      conditions.push(`e.estado IN ('publicado', 'en_curso', 'suspendido')`);
    }

    if (filters.estado) {
      params.push(filters.estado);
      conditions.push(`e.estado = $${params.length}`);
    }

    if (filters.categoria) {
      params.push(filters.categoria);
      conditions.push(`e.categoria = $${params.length}`);
    }

    if (filters.etiqueta) {
      params.push(filters.etiqueta);
      conditions.push(`$${params.length} = ANY(e.etiquetas)`);
    }

    if (filters.q) {
      params.push(`%${filters.q}%`);
      const idx = params.length;
      conditions.push(`(e.titulo ILIKE $${idx} OR e.descripcion ILIKE $${idx})`);
    }

    if (filters.desde) {
      params.push(filters.desde);
      conditions.push(`e.starts_at >= $${params.length}`);
    }

    if (filters.hasta) {
      params.push(filters.hasta);
      conditions.push(`e.starts_at <= $${params.length}`);
    }

    return { whereClause: conditions.join(' AND '), params };
  };

  const countQuery = buildFilterClause(filters.ambito === 'explorar' ? [] : [userId]);
  const countRes = await pool.query<{ total: string }>(
    `SELECT COUNT(*)::text AS total FROM events e WHERE ${countQuery.whereClause}`,
    countQuery.params
  );
  const total = Number(countRes.rows[0]?.total ?? 0);

  const listQuery = buildFilterClause([userId]);
  const offset = (filters.page - 1) * filters.limit;
  const listParams = [...listQuery.params, filters.limit, offset];
  const limitIdx = listQuery.params.length + 1;
  const offsetIdx = listQuery.params.length + 2;

  const listRes = await pool.query<RawEventRow>(
    `SELECT ${EVENT_SELECT_WITH_META}
     FROM events e
     WHERE ${listQuery.whereClause}
     ORDER BY e.starts_at ASC, e.id ASC
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    listParams
  );

  return {
    items: listRes.rows.map(mapEvent),
    total,
    page: filters.page,
    limit: filters.limit,
  };
}

export type UpdateEventResult =
  | {
      status: 'ok';
      event: EventRecord;
      scheduleChanged: boolean;
      previousVisibility: EventVisibility;
    }
  | { status: 'not_found' }
  | { status: 'final_readonly'; current: EventRecord }
  | { status: 'version_conflict'; actual: EventRecord }
  | { status: 'invalid_dates'; error: string };

export async function updateEvent(
  eventId: number,
  ownerId: number,
  patch: UpdateEventInput,
  baseVersion?: number
): Promise<UpdateEventResult> {
  const current = await findOwnedEventById(eventId, ownerId);
  if (!current) {
    return { status: 'not_found' };
  }

  if (isFinalStatus(current.estado)) {
    return { status: 'final_readonly', current };
  }

  if (baseVersion !== undefined && current.version !== baseVersion) {
    return { status: 'version_conflict', actual: current };
  }

  const nextStartsAt = patch.startsAt ?? current.startsAt;
  const nextEndsAt = patch.endsAt ?? current.endsAt;
  const startMs = new Date(nextStartsAt).getTime();
  const endMs = new Date(nextEndsAt).getTime();
  if (endMs <= startMs) {
    return {
      status: 'invalid_dates',
      error: 'La fecha de término debe ser posterior a la fecha de inicio.',
    };
  }
  if (endMs - startMs > 30 * 24 * 60 * 60 * 1000) {
    return {
      status: 'invalid_dates',
      error: 'La duración del evento no puede superar los 30 días.',
    };
  }

  const nextLat = patch.latitude !== undefined ? patch.latitude : current.latitude;
  const nextLon = patch.longitude !== undefined ? patch.longitude : current.longitude;
  if ((nextLat === null) !== (nextLon === null)) {
    return {
      status: 'invalid_dates',
      error: 'Las coordenadas de latitud y longitud deben enviarse en pareja.',
    };
  }

  const scheduleChanged =
    new Date(nextStartsAt).getTime() !== new Date(current.startsAt).getTime() ||
    new Date(nextEndsAt).getTime() !== new Date(current.endsAt).getTime();

  const res = await pool.query<RawEventRow>(
    `UPDATE events
     SET titulo = $3,
         descripcion = $4,
         categoria = $5,
         etiquetas = $6,
         starts_at = $7,
         ends_at = $8,
         zona_horaria = $9,
         lugar = $10,
         latitude = $11,
         longitude = $12,
         visibilidad = $13,
         cupo = $14,
         version = version + 1,
         updated_at = now()
     WHERE id = $2 AND owner_id = $1 AND deleted_at IS NULL
     RETURNING
       id, owner_id, client_id, titulo, descripcion, categoria, etiquetas,
       starts_at, ends_at, zona_horaria, lugar, latitude, longitude,
       estado, visibilidad, cupo, provider, external_id, version,
       deleted_at, created_at, updated_at,
       (SELECT a.estado FROM attendances a WHERE a.event_id = events.id AND a.user_id = $1) AS mi_asistencia,
       (SELECT COUNT(*)::int FROM attendances a WHERE a.event_id = events.id AND a.estado = 'asistire') AS asistentes_confirmados`,
    [
      ownerId,
      eventId,
      patch.titulo ?? current.titulo,
      patch.descripcion ?? current.descripcion,
      patch.categoria ?? current.categoria,
      patch.etiquetas ?? current.etiquetas,
      nextStartsAt,
      nextEndsAt,
      patch.zonaHoraria ?? current.zonaHoraria,
      patch.lugar !== undefined ? patch.lugar : current.lugar,
      nextLat,
      nextLon,
      patch.visibilidad ?? current.visibilidad,
      patch.cupo !== undefined ? patch.cupo : current.cupo,
    ]
  );

  if (res.rowCount === 0) {
    return { status: 'not_found' };
  }

  return {
    status: 'ok',
    event: mapEvent(res.rows[0]),
    scheduleChanged,
    previousVisibility: current.visibilidad,
  };
}

export async function softDeleteEvent(
  eventId: number,
  ownerId: number
): Promise<EventRecord | null> {
  const res = await pool.query<RawEventRow>(
    `UPDATE events
     SET deleted_at = now(),
         version = version + 1,
         updated_at = now()
     WHERE id = $2 AND owner_id = $1 AND deleted_at IS NULL
     RETURNING
       id, owner_id, client_id, titulo, descripcion, categoria, etiquetas,
       starts_at, ends_at, zona_horaria, lugar, latitude, longitude,
       estado, visibilidad, cupo, provider, external_id, version,
       deleted_at, created_at, updated_at,
       NULL::varchar AS mi_asistencia,
       0::int AS asistentes_confirmados`,
    [ownerId, eventId]
  );
  if (res.rowCount === 0) return null;
  return mapEvent(res.rows[0]);
}

export type ChangeStatusResult =
  | { status: 'ok'; event: EventRecord; previousStatus: EventStatus }
  | { status: 'not_found' }
  | { status: 'invalid_transition'; from: EventStatus; to: EventStatus; reason?: string }
  | { status: 'has_confirmed_attendees' };

export async function changeEventStatus(
  eventId: number,
  ownerId: number,
  nextStatus: EventStatus,
  now: Date = new Date()
): Promise<ChangeStatusResult> {
  const current = await findOwnedEventById(eventId, ownerId);
  if (!current) {
    return { status: 'not_found' };
  }

  if (!canTransition(current.estado, nextStatus)) {
    return { status: 'invalid_transition', from: current.estado, to: nextStatus };
  }

  const timeReason = getTimeTransitionBlockReason(nextStatus, current.startsAt, now);
  if (timeReason) {
    return {
      status: 'invalid_transition',
      from: current.estado,
      to: nextStatus,
      reason: timeReason,
    };
  }

  if (current.estado === 'publicado' && nextStatus === 'borrador') {
    const confirmed = await pool.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total
       FROM attendances
       WHERE event_id = $1 AND estado = 'asistire'`,
      [eventId]
    );
    if (Number(confirmed.rows[0]?.total ?? 0) > 0) {
      return { status: 'has_confirmed_attendees' };
    }
  }

  const res = await pool.query<RawEventRow>(
    `UPDATE events
     SET estado = $3,
         version = version + 1,
         updated_at = now()
     WHERE id = $2 AND owner_id = $1 AND deleted_at IS NULL
     RETURNING
       id, owner_id, client_id, titulo, descripcion, categoria, etiquetas,
       starts_at, ends_at, zona_horaria, lugar, latitude, longitude,
       estado, visibilidad, cupo, provider, external_id, version,
       deleted_at, created_at, updated_at,
       (SELECT a.estado FROM attendances a WHERE a.event_id = events.id AND a.user_id = $1) AS mi_asistencia,
       (SELECT COUNT(*)::int FROM attendances a WHERE a.event_id = events.id AND a.estado = 'asistire') AS asistentes_confirmados`,
    [ownerId, eventId, nextStatus]
  );

  if (res.rowCount === 0) {
    return { status: 'not_found' };
  }

  return { status: 'ok', event: mapEvent(res.rows[0]), previousStatus: current.estado };
}

export interface ChangesPayload {
  eventos: EventRecord[];
  eliminados: Array<{ id: number; updatedAt: string }>;
  asistencias: Array<{ eventId: number; estado: AttendanceStatus; updatedAt: string }>;
  ahora: string;
}

export async function getChangesSince(userId: number, sinceIso: string): Promise<ChangesPayload> {
  const ahora = new Date().toISOString();

  const [updatedEvents, deletedEvents, updatedAttendances] = await Promise.all([
    pool.query<RawEventRow>(
      `SELECT ${EVENT_SELECT_WITH_META}
       FROM events e
       WHERE e.deleted_at IS NULL
         AND e.updated_at > $2
         AND (
           e.owner_id = $1
           OR (
             EXISTS (SELECT 1 FROM attendances a WHERE a.event_id = e.id AND a.user_id = $1)
             AND e.visibilidad = 'publico'
             AND e.estado IN ('publicado', 'en_curso', 'suspendido', 'cancelado', 'finalizado')
           )
         )
       ORDER BY e.updated_at ASC`,
      [userId, sinceIso]
    ),
    pool.query<{ id: number; updated_at: Date }>(
      `SELECT e.id, e.updated_at
       FROM events e
       WHERE e.deleted_at IS NOT NULL
         AND e.updated_at > $2
         AND (
           e.owner_id = $1
           OR EXISTS (SELECT 1 FROM attendances a WHERE a.event_id = e.id AND a.user_id = $1)
         )
       ORDER BY e.updated_at ASC`,
      [userId, sinceIso]
    ),
    pool.query<{ event_id: number; estado: AttendanceStatus; updated_at: Date }>(
      `SELECT a.event_id, a.estado, a.updated_at
       FROM attendances a
       INNER JOIN events e ON e.id = a.event_id
       WHERE a.user_id = $1
         AND a.updated_at > $2
         AND e.deleted_at IS NULL
       ORDER BY a.updated_at ASC`,
      [userId, sinceIso]
    ),
  ]);

  return {
    eventos: updatedEvents.rows.map(mapEvent),
    eliminados: deletedEvents.rows.map((r) => ({
      id: r.id,
      updatedAt: r.updated_at.toISOString(),
    })),
    asistencias: updatedAttendances.rows.map((r) => ({
      eventId: r.event_id,
      estado: r.estado,
      updatedAt: r.updated_at.toISOString(),
    })),
    ahora,
  };
}
