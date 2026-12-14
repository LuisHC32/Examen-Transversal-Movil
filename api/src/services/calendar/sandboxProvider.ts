import crypto from 'crypto';
import { pool } from '../../db/pool';
import {
  CalendarProvider,
  CalendarProviderName,
  ConnectionContext,
  ExternalEvent,
  ExternalEventInput,
  ProviderTokens,
} from './types';

interface RawSandboxRow {
  external_id: string;
  titulo: string;
  descripcion: string;
  lugar: string | null;
  starts_at: Date;
  ends_at: Date;
}

function mapSandbox(row: RawSandboxRow): ExternalEvent {
  return {
    externalId: row.external_id,
    titulo: row.titulo,
    descripcion: row.descripcion,
    lugar: row.lugar,
    startsAt: row.starts_at.toISOString(),
    endsAt: row.ends_at.toISOString(),
    etag: `sb-${row.starts_at.getTime()}-${row.titulo.length}`,
  };
}

export async function seedSandboxEventsForUser(
  userId: number,
  provider: CalendarProviderName
): Promise<void> {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const hour = 60 * 60 * 1000;
  const label = provider === 'google' ? 'Google' : 'Outlook';

  const samples = [
    {
      externalId: `sandbox-${provider}-1`,
      titulo: `Reunión semanal (${label})`,
      descripcion: `Evento de demostración sincronizado desde ${label} Calendar.`,
      lugar: 'Sala Virtual',
      startsAt: new Date(now + 2 * day).toISOString(),
      endsAt: new Date(now + 2 * day + hour).toISOString(),
    },
    {
      externalId: `sandbox-${provider}-2`,
      titulo: `Presentación de proyecto (${label})`,
      descripcion: 'Revisión de avances con el equipo.',
      lugar: 'Oficina Central, Santiago',
      startsAt: new Date(now + 5 * day).toISOString(),
      endsAt: new Date(now + 5 * day + 2 * hour).toISOString(),
    },
    {
      externalId: `sandbox-${provider}-3`,
      titulo: `Charla técnica invitada (${label})`,
      descripcion: 'Sesión abierta de arquitectura móvil.',
      lugar: 'Auditorio 2',
      startsAt: new Date(now + 8 * day).toISOString(),
      endsAt: new Date(now + 8 * day + 2 * hour).toISOString(),
    },
  ];

  for (const s of samples) {
    await pool.query(
      `INSERT INTO sandbox_calendar_events (
        user_id, provider, external_id, titulo, descripcion, lugar, starts_at, ends_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (user_id, provider, external_id) DO NOTHING`,
      [userId, provider, s.externalId, s.titulo, s.descripcion, s.lugar, s.startsAt, s.endsAt]
    );
  }
}

export class SandboxCalendarProvider implements CalendarProvider {
  readonly nombre: CalendarProviderName;
  readonly modo = 'sandbox' as const;

  constructor(nombre: CalendarProviderName) {
    this.nombre = nombre;
  }

  getAuthUrl(): null {
    return null;
  }

  async exchangeCode(): Promise<ProviderTokens> {
    throw new Error('El modo demostración no usa canje de código OAuth.');
  }

  async listEvents(conn: ConnectionContext, desde: Date, hasta: Date): Promise<ExternalEvent[]> {
    const res = await pool.query<RawSandboxRow>(
      `SELECT external_id, titulo, descripcion, lugar, starts_at, ends_at
       FROM sandbox_calendar_events
       WHERE user_id = $1 AND provider = $2
         AND starts_at >= $3 AND starts_at <= $4
       ORDER BY starts_at ASC
       LIMIT 500`,
      [conn.userId, this.nombre, desde.toISOString(), hasta.toISOString()]
    );
    return res.rows.map(mapSandbox);
  }

  async createEvent(conn: ConnectionContext, e: ExternalEventInput): Promise<ExternalEvent> {
    const externalId = `sb-exp-${this.nombre}-${crypto.randomUUID()}`;
    const res = await pool.query<RawSandboxRow>(
      `INSERT INTO sandbox_calendar_events (
        user_id, provider, external_id, titulo, descripcion, lugar, starts_at, ends_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING external_id, titulo, descripcion, lugar, starts_at, ends_at`,
      [conn.userId, this.nombre, externalId, e.titulo, e.descripcion, e.lugar, e.startsAt, e.endsAt]
    );
    return mapSandbox(res.rows[0]);
  }

  async updateEvent(
    conn: ConnectionContext,
    externalId: string,
    e: ExternalEventInput
  ): Promise<ExternalEvent> {
    const res = await pool.query<RawSandboxRow>(
      `UPDATE sandbox_calendar_events
       SET titulo = $4, descripcion = $5, lugar = $6, starts_at = $7, ends_at = $8
       WHERE user_id = $1 AND provider = $2 AND external_id = $3
       RETURNING external_id, titulo, descripcion, lugar, starts_at, ends_at`,
      [conn.userId, this.nombre, externalId, e.titulo, e.descripcion, e.lugar, e.startsAt, e.endsAt]
    );
    if (res.rowCount === 0) {
      return this.createEvent(conn, e);
    }
    return mapSandbox(res.rows[0]);
  }

  async deleteEvent(conn: ConnectionContext, externalId: string): Promise<void> {
    await pool.query(
      `DELETE FROM sandbox_calendar_events
       WHERE user_id = $1 AND provider = $2 AND external_id = $3`,
      [conn.userId, this.nombre, externalId]
    );
  }
}
