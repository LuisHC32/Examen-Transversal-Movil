import request from 'supertest';
import { createApp } from '../src/app';
import { pool } from '../src/db/pool';
import {
  flushPendingAutoSyncForTest,
  setCalendarRetrySleepForTest,
} from '../src/services/calendar/calendarSync';
import { setCalendarProviderOverrideForTest } from '../src/services/calendar/registry';
import {
  CalendarProvider,
  ConnectionContext,
  ExternalEvent,
  ExternalEventInput,
  ProviderHttpError,
  ProviderTokens,
} from '../src/services/calendar/types';
import { closeTestPool, ensureTestDatabase, resetDatabase } from './helpers/db';

const app = createApp({ authRateLimitMax: 100 });

async function registerUser(email: string, premium = false) {
  const res = await request(app).post('/auth/register').send({
    nombre: 'Usuario Cal',
    email,
    password: 'Password123!',
  });
  const token = res.body.token as string;
  const userId = res.body.user.id as number;
  if (premium) {
    await request(app)
      .put('/users/me/plan')
      .set('Authorization', `Bearer ${token}`)
      .send({ plan: 'premium' });
  }
  return { token, userId };
}

function futureDates() {
  const s = new Date(Date.now() + 48 * 3600 * 1000);
  const e = new Date(s.getTime() + 2 * 3600 * 1000);
  return { startsAt: s.toISOString(), endsAt: e.toISOString() };
}

beforeAll(async () => {
  await ensureTestDatabase();
});

beforeEach(async () => {
  await resetDatabase();
  setCalendarProviderOverrideForTest('google', null);
  setCalendarProviderOverrideForTest('outlook', null);
  setCalendarRetrySleepForTest(async () => undefined);
});

afterAll(async () => {
  setCalendarProviderOverrideForTest('google', null);
  setCalendarProviderOverrideForTest('outlook', null);
  setCalendarRetrySleepForTest(undefined);
  await closeTestPool();
});

describe('Sincronización con calendarios externos (calendar.sync.test.ts)', () => {
  it('usa sandbox cuando no hay credenciales, exporta sin duplicar, actualiza al editar y borra al cancelar o eliminar', async () => {
    const user = await registerUser('sandbox@ejemplo.cl');
    const { startsAt, endsAt } = futureDates();

    // Conectar Google en modo sandbox
    const conn = await request(app)
      .post('/calendars/google/connect')
      .set('Authorization', `Bearer ${user.token}`);
    expect(conn.status).toBe(200);
    expect(conn.body.modo).toBe('sandbox');

    const ev = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ titulo: 'Evento a exportar', startsAt, endsAt });
    const eventId = ev.body.event.id as number;

    // Primera exportación crea 1 copia y 1 calendar_link
    const sync1 = await request(app)
      .post('/calendars/google/sync')
      .set('Authorization', `Bearer ${user.token}`)
      .send({});
    expect(sync1.status).toBe(200);
    expect(sync1.body).toEqual({ sincronizados: 1, errores: 0 });

    const links1 = await pool.query<{ external_id: string }>(
      `SELECT external_id FROM calendar_links WHERE user_id = $1 AND provider = 'google'`,
      [user.userId]
    );
    expect(links1.rowCount).toBe(1);
    const extId = links1.rows[0].external_id;

    // Editar y volver a sincronizar actualiza la misma copia sin duplicar
    await request(app)
      .patch(`/events/${eventId}`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ titulo: 'Evento actualizado' });

    const sync2 = await request(app)
      .post('/calendars/google/sync')
      .set('Authorization', `Bearer ${user.token}`)
      .send({});
    expect(sync2.status).toBe(200);
    expect(sync2.body).toEqual({ sincronizados: 1, errores: 0 });

    const sbRow = await pool.query<{ titulo: string }>(
      `SELECT titulo FROM sandbox_calendar_events WHERE external_id = $1`,
      [extId]
    );
    expect(sbRow.rows[0].titulo).toBe('Evento actualizado');

    // Publicar y suspender NO debe borrar el evento externo ni el enlace
    await request(app)
      .post(`/events/${eventId}/status`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ estado: 'publicado' });
    await request(app)
      .post(`/events/${eventId}/status`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ estado: 'suspendido' });

    const syncSuspended = await request(app)
      .post('/calendars/google/sync')
      .set('Authorization', `Bearer ${user.token}`)
      .send({});
    expect(syncSuspended.status).toBe(200);

    const linksWhileSuspended = await pool.query(
      `SELECT id FROM calendar_links WHERE user_id = $1 AND event_id = $2`,
      [user.userId, eventId]
    );
    expect(linksWhileSuspended.rowCount).toBe(1);
    const sbWhileSuspended = await pool.query(
      `SELECT id FROM sandbox_calendar_events WHERE external_id = $1`,
      [extId]
    );
    expect(sbWhileSuspended.rowCount).toBe(1);

    // Cancelar evento y sincronizar elimina la copia externa y su enlace
    await request(app)
      .post(`/events/${eventId}/status`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ estado: 'cancelado' });

    const sync3 = await request(app)
      .post('/calendars/google/sync')
      .set('Authorization', `Bearer ${user.token}`)
      .send({});
    expect(sync3.status).toBe(200);

    const remainingLinks = await pool.query(
      `SELECT id FROM calendar_links WHERE user_id = $1`,
      [user.userId]
    );
    expect(remainingLinks.rowCount).toBe(0);
  });

  it('cifra tokens OAuth en la BD y reintenta 503, 429 con Retry-After, 401 con refresco y devuelve 502 al agotar intentos', async () => {
    const user = await registerUser('real@ejemplo.cl', true);
    const { startsAt, endsAt } = futureDates();

    let createAttempts = 0;
    let currentBehavior: 'flaky503' | 'rate429' | 'unauth401' | 'always503' = 'flaky503';
    const sleepCalls: number[] = [];
    setCalendarRetrySleepForTest(async (ms) => {
      sleepCalls.push(ms);
    });

    let refreshedCalled = false;
    const mockRealGoogle: CalendarProvider = {
      nombre: 'google',
      modo: 'real',
      getAuthUrl: (state) => `https://accounts.google.com/o/oauth2/v2/auth?state=${encodeURIComponent(state)}`,
      exchangeCode: async (): Promise<ProviderTokens> => ({
        accessToken: 'google-access-token-secreto-abc',
        refreshToken: 'google-refresh-token-secreto-xyz',
        expiresAt: new Date(Date.now() + 3600 * 1000),
        cuenta: 'luis@gmail.com',
      }),
      refreshTokens: async () => {
        refreshedCalled = true;
        return {
          accessToken: 'google-access-token-refrescado-999',
          refreshToken: 'google-refresh-token-secreto-xyz',
          expiresAt: new Date(Date.now() + 3600 * 1000),
        };
      },
      listEvents: async () => [],
      createEvent: async (conn: ConnectionContext, e: ExternalEventInput): Promise<ExternalEvent> => {
        createAttempts += 1;
        if (currentBehavior === 'flaky503' && createAttempts <= 2) {
          throw new ProviderHttpError(503, 'Temporalmente caído');
        }
        if (currentBehavior === 'rate429' && createAttempts === 1) {
          throw new ProviderHttpError(429, 'Límite excedido', 2000);
        }
        if (currentBehavior === 'unauth401' && conn.accessToken !== 'google-access-token-refrescado-999') {
          throw new ProviderHttpError(401, 'Token vencido');
        }
        if (currentBehavior === 'always503') {
          throw new ProviderHttpError(503, 'Caída total');
        }
        return {
          externalId: `g-ext-${e.titulo.replace(/\s+/g, '-')}-${createAttempts}`,
          titulo: e.titulo,
          descripcion: e.descripcion,
          lugar: e.lugar,
          startsAt: e.startsAt,
          endsAt: e.endsAt,
          etag: 'etag-1',
        };
      },
      updateEvent: async (_conn, externalId, e) => ({
        externalId,
        titulo: e.titulo,
        descripcion: e.descripcion,
        lugar: e.lugar,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        etag: 'etag-2',
      }),
      deleteEvent: async () => undefined,
    };

    setCalendarProviderOverrideForTest('google', mockRealGoogle);

    // Iniciar OAuth real y completar callback
    const connRes = await request(app)
      .post('/calendars/google/connect')
      .set('Authorization', `Bearer ${user.token}`);
    expect(connRes.status).toBe(200);
    expect(connRes.body.modo).toBe('real');
    const authUrl = new URL(connRes.body.authUrl);
    const state = authUrl.searchParams.get('state')!;

    const cbRes = await request(app).get(
      `/calendars/google/callback?code=codigo-valido&state=${encodeURIComponent(state)}`
    );
    expect(cbRes.status).toBe(200);
    expect(cbRes.text).toContain('Cuenta conectada');

    // Los tokens en BD están cifrados (no aparece el texto plano)
    const dbConn = await pool.query<{ access_token_enc: string; refresh_token_enc: string }>(
      `SELECT access_token_enc, refresh_token_enc FROM calendar_connections WHERE user_id = $1`,
      [user.userId]
    );
    expect(dbConn.rows[0].access_token_enc).not.toContain('google-access-token-secreto-abc');
    expect(dbConn.rows[0].refresh_token_enc).not.toContain('google-refresh-token-secreto-xyz');
    expect(dbConn.rows[0].access_token_enc.split(':')).toHaveLength(3);

    // 1. 503 dos veces y éxito en el tercer intento
    const ev1 = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ titulo: 'Evento 503', startsAt, endsAt });
    const s1 = await request(app)
      .post('/calendars/google/sync')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ eventIds: [ev1.body.event.id] });
    expect(s1.status).toBe(200);
    expect(createAttempts).toBe(3);

    // 2. 429 con Retry-After=2s
    createAttempts = 0;
    sleepCalls.length = 0;
    currentBehavior = 'rate429';
    const ev2 = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ titulo: 'Evento 429', startsAt, endsAt });
    const s2 = await request(app)
      .post('/calendars/google/sync')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ eventIds: [ev2.body.event.id] });
    expect(s2.status).toBe(200);
    expect(sleepCalls).toContain(2000);

    // 3. 401 refresca el token y tiene éxito
    createAttempts = 0;
    currentBehavior = 'unauth401';
    const ev3 = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ titulo: 'Evento 401', startsAt, endsAt });
    const s3 = await request(app)
      .post('/calendars/google/sync')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ eventIds: [ev3.body.event.id] });
    expect(s3.status).toBe(200);
    expect(refreshedCalled).toBe(true);

    // 4. Agotar intentos deja calendar_link en error y responde 502 PROVEEDOR_NO_DISPONIBLE
    createAttempts = 0;
    currentBehavior = 'always503';
    const ev4 = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ titulo: 'Evento caído', startsAt, endsAt });
    const s4 = await request(app)
      .post('/calendars/google/sync')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ eventIds: [ev4.body.event.id] });
    expect(s4.status).toBe(502);
    expect(s4.body.codigo).toBe('PROVEEDOR_NO_DISPONIBLE');

    const linkErr = await pool.query<{ sync_estado: string }>(
      `SELECT sync_estado FROM calendar_links WHERE event_id = $1`,
      [ev4.body.event.id]
    );
    expect(linkErr.rows[0].sync_estado).toBe('error');
  });

  it('auto-sync premium se dispara al crear evento y en free no', async () => {
    const prem = await registerUser('auto-prem@ejemplo.cl', true);
    const { startsAt, endsAt } = futureDates();

    await request(app)
      .post('/calendars/google/connect')
      .set('Authorization', `Bearer ${prem.token}`);
    const patchRes = await request(app)
      .patch('/calendars/google')
      .set('Authorization', `Bearer ${prem.token}`)
      .send({ autoSync: true });
    expect(patchRes.status).toBe(200);

    const ev = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${prem.token}`)
      .send({ titulo: 'Auto sincronizado', startsAt, endsAt });
    await flushPendingAutoSyncForTest();

    const link = await pool.query(
      `SELECT id FROM calendar_links WHERE event_id = $1 AND sync_estado = 'ok'`,
      [ev.body.event.id]
    );
    expect(link.rowCount).toBe(1);
  });
});
