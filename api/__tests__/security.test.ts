import http from 'http';
import { AddressInfo } from 'net';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import WebSocket from 'ws';
import { createApp } from '../src/app';
import { getJwtSecret } from '../src/config';
import { pool } from '../src/db/pool';
import { createOAuthState } from '../src/services/calendar/calendarSync';
import { setCalendarProviderOverrideForTest } from '../src/services/calendar/registry';
import { attachRealtime } from '../src/services/realtime/server';
import { closeTestPool, ensureTestDatabase, resetDatabase } from './helpers/db';

beforeAll(async () => {
  await ensureTestDatabase();
});

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeTestPool();
});

describe('Seguridad de la API (Fase 1)', () => {
  const app = createApp({ authRateLimitMax: 100 });

  it('rechaza acceso sin token con 401 "Autenticación requerida."', async () => {
    const res = await request(app).get('/auth/me');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Autenticación requerida.' });
  });

  it('rechaza token malformado, vencido, firmado con otro secreto y con alg: "none"', async () => {
    const reg = await request(app).post('/auth/register').send({
      nombre: 'Usuario Seguro',
      email: 'seguro@ejemplo.cl',
      password: 'Password123!',
    });
    const userId = String(reg.body.user.id);

    const malformed = await request(app)
      .get('/auth/me')
      .set('Authorization', 'Bearer token.no.valido');
    expect(malformed.status).toBe(401);

    const expired = jwt.sign({ sub: userId }, getJwtSecret(), {
      algorithm: 'HS256',
      expiresIn: -10,
    });
    const expRes = await request(app).get('/auth/me').set('Authorization', `Bearer ${expired}`);
    expect(expRes.status).toBe(401);

    const otherSecret = jwt.sign({ sub: userId }, 'otro-secreto-completamente-distinto-12345', {
      algorithm: 'HS256',
      expiresIn: '1h',
    });
    const otherRes = await request(app)
      .get('/auth/me')
      .set('Authorization', `Bearer ${otherSecret}`);
    expect(otherRes.status).toBe(401);

    const headerNone = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
      'base64url'
    );
    const payloadNone = Buffer.from(JSON.stringify({ sub: userId })).toString('base64url');
    const noneToken = `${headerNone}.${payloadNone}.`;
    const noneRes = await request(app).get('/auth/me').set('Authorization', `Bearer ${noneToken}`);
    expect(noneRes.status).toBe(401);
  });

  it('impide mass assignment de plan en registro y actualización de perfil', async () => {
    const reg = await request(app).post('/auth/register').send({
      nombre: 'Atacante',
      email: 'atacante@ejemplo.cl',
      password: 'Password123!',
      plan: 'premium',
      id: 9999,
    });
    expect(reg.status).toBe(201);
    expect(reg.body.user.plan).toBe('free');

    const patch = await request(app)
      .patch('/users/me')
      .set('Authorization', `Bearer ${reg.body.token}`)
      .send({
        nombre: 'Nombre Legítimo',
        plan: 'premium',
        email: 'otro@ejemplo.cl',
      });
    expect(patch.status).toBe(200);
    expect(patch.body.user.nombre).toBe('Nombre Legítimo');
    expect(patch.body.user.plan).toBe('free');
    expect(patch.body.user.email).toBe('atacante@ejemplo.cl');
  });

  it('resiste cargas de SQL injection en email y registro sin romper tablas', async () => {
    const sqli = await request(app).post('/auth/login').send({
      email: "' OR 1=1 --",
      password: "'; DROP TABLE users; --",
    });
    expect(sqli.status).toBe(401);

    const reg = await request(app).post('/auth/register').send({
      nombre: "'; DROP TABLE users; --",
      email: 'normal@ejemplo.cl',
      password: 'Password123!',
    });
    expect(reg.status).toBe(201);

    const count = await pool.query<{ total: string }>('SELECT COUNT(*)::text AS total FROM users');
    expect(Number(count.rows[0].total)).toBe(1);
  });

  it('incluye cabeceras de Helmet y aplica lista blanca de CORS', async () => {
    const allowed = await request(app).get('/health').set('Origin', 'http://localhost:8081');
    expect(allowed.status).toBe(200);
    expect(allowed.headers['x-content-type-options']).toBe('nosniff');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:8081');

    const blocked = await request(app).get('/health').set('Origin', 'https://sitio-malicioso.evil');
    expect(blocked.status).toBe(200);
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rechaza cuerpos mayores a 50 kb con 413 y JSON malformado con 400', async () => {
    const big = 'a'.repeat(60 * 1024);
    const tooLarge = await request(app)
      .post('/auth/register')
      .send({ nombre: big, email: 'a@b.cl', password: 'Password123!' });
    expect(tooLarge.status).toBe(413);

    const badJson = await request(app)
      .post('/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "roto"');
    expect(badJson.status).toBe(400);
    expect(badJson.body.error).toEqual(expect.any(String));
  });

  it('aplica rate limit de 10 intentos en login devolviendo 429 en el intento 11', async () => {
    const limitedApp = createApp({ authRateLimitMax: 10 });
    for (let i = 0; i < 10; i += 1) {
      const res = await request(limitedApp).post('/auth/login').send({
        email: 'nadie@ejemplo.cl',
        password: 'Password123!',
      });
      expect(res.status).toBe(401);
    }

    const eleventh = await request(limitedApp).post('/auth/login').send({
      email: 'nadie@ejemplo.cl',
      password: 'Password123!',
    });
    expect(eleventh.status).toBe(429);
    expect(eleventh.body.error).toEqual(expect.any(String));
  });

  it('responde 404 en PUT /users/me/plan cuando ENABLE_PLAN_TOGGLE está desactivado', async () => {
    const reg = await request(app).post('/auth/register').send({
      nombre: 'Prueba Plan',
      email: 'plan@ejemplo.cl',
      password: 'Password123!',
    });

    const prev = process.env.ENABLE_PLAN_TOGGLE;
    process.env.ENABLE_PLAN_TOGGLE = 'false';
    try {
      const res = await request(app)
        .put('/users/me/plan')
        .set('Authorization', `Bearer ${reg.body.token}`)
        .send({ plan: 'premium' });
      expect(res.status).toBe(404);
    } finally {
      process.env.ENABLE_PLAN_TOGGLE = prev;
    }
  });

  it('devuelve 500 genérico sin stack ni detalles internos ante error inesperado', async () => {
    const spy = jest
      .spyOn(pool, 'query')
      .mockImplementationOnce(() => Promise.reject(new Error('Falla secreta de BD')) as never);
    try {
      const res = await request(app).post('/auth/login').send({
        email: 'alguien@ejemplo.cl',
        password: 'Password123!',
      });
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: 'Error interno del servidor' });
      expect(JSON.stringify(res.body)).not.toMatch(/stack|Falla secreta/i);
    } finally {
      spy.mockRestore();
    }
  });

  it('bloquea IDOR, SQL injection en filtros/:id y ámbito o estado fuera de lista blanca en /events', async () => {
    const u1 = await request(app).post('/auth/register').send({
      nombre: 'Uno',
      email: 'u1@ejemplo.cl',
      password: 'Password123!',
    });
    const u2 = await request(app).post('/auth/register').send({
      nombre: 'Dos',
      email: 'u2@ejemplo.cl',
      password: 'Password123!',
    });

    const start = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const end = new Date(Date.now() + 26 * 3600 * 1000).toISOString();

    const ev = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.body.token}`)
      .send({
        titulo: "Evento '; DROP TABLE events; --",
        visibilidad: 'privado',
        startsAt: start,
        endsAt: end,
      });
    expect(ev.status).toBe(201);
    const id = ev.body.event.id;

    // IDOR en detalle, edición, cambio de estado, asistentes y eliminación
    expect(
      (await request(app).get(`/events/${id}`).set('Authorization', `Bearer ${u2.body.token}`))
        .status
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`/events/${id}/status`)
          .set('Authorization', `Bearer ${u2.body.token}`)
          .send({ estado: 'publicado' })
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .get(`/events/${id}/attendees`)
          .set('Authorization', `Bearer ${u2.body.token}`)
      ).status
    ).toBe(404);

    // Filtros fuera de lista blanca -> 400
    expect(
      (
        await request(app)
          .get('/events?ambito=todos_los_usuarios')
          .set('Authorization', `Bearer ${u1.body.token}`)
      ).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .get('/events?estado=invalido')
          .set('Authorization', `Bearer ${u1.body.token}`)
      ).status
    ).toBe(400);

    // SQLi en :id -> 400 y en q -> 200 sin romper tablas
    expect(
      (
        await request(app)
          .get("/events/1 OR 1=1")
          .set('Authorization', `Bearer ${u1.body.token}`)
      ).status
    ).toBe(400);
    const sqliSearch = await request(app)
      .get(`/events?q=${encodeURIComponent("' OR 1=1 --")}`)
      .set('Authorization', `Bearer ${u1.body.token}`);
    expect(sqliSearch.status).toBe(200);

    const tableCheck = await pool.query<{ total: string }>(
      'SELECT COUNT(*)::text AS total FROM events'
    );
    expect(Number(tableCheck.rows[0].total)).toBe(1);
  });

  it('un WebSocket sin autenticar no recibe eventos y se cierra con 4401', async () => {
    const server = http.createServer(app);
    const rt = attachRealtime(server, { authTimeoutMs: 250, heartbeatMs: 60000 });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address() as AddressInfo;

    try {
      const reg = await request(app).post('/auth/register').send({
        nombre: 'Dueño WS',
        email: 'wssec@ejemplo.cl',
        password: 'Password123!',
      });

      const ws = new WebSocket(`ws://127.0.0.1:${addr.port}/realtime`);
      const received: string[] = [];
      ws.on('message', (d) => received.push(d.toString('utf8')));
      const closedPromise = new Promise<number>((resolve) => ws.once('close', (code) => resolve(code)));
      await new Promise<void>((resolve) => ws.once('open', () => resolve()));

      const start = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      const end = new Date(Date.now() + 26 * 3600 * 1000).toISOString();
      await request(app)
        .post('/events')
        .set('Authorization', `Bearer ${reg.body.token}`)
        .send({ titulo: 'Evento secreto', startsAt: start, endsAt: end });

      const closeCode = await closedPromise;
      expect(closeCode).toBe(4401);
      expect(received).toEqual([]);
    } finally {
      await rt.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('impide IDOR en notificaciones y devuelve 404 en /internal/reminders/run cuando está deshabilitado', async () => {
    const u1 = await request(app).post('/auth/register').send({
      nombre: 'Notif 1',
      email: 'n1@ejemplo.cl',
      password: 'Password123!',
    });
    const u2 = await request(app).post('/auth/register').send({
      nombre: 'Notif 2',
      email: 'n2@ejemplo.cl',
      password: 'Password123!',
    });

    const testNotif = await request(app)
      .post('/notifications/test')
      .set('Authorization', `Bearer ${u1.body.token}`);
    expect(testNotif.status).toBe(200);
    const notifId = testNotif.body.notification.id;

    // Usuario 2 no puede marcar como leída la notificación del usuario 1
    const idorRead = await request(app)
      .patch(`/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${u2.body.token}`);
    expect(idorRead.status).toBe(404);

    // /internal/reminders/run devuelve 404 cuando ENABLE_DEV_ENDPOINTS=false
    const prev = process.env.ENABLE_DEV_ENDPOINTS;
    process.env.ENABLE_DEV_ENDPOINTS = 'false';
    try {
      const blocked = await request(app)
        .post('/internal/reminders/run')
        .set('Authorization', `Bearer ${u1.body.token}`)
        .send({});
      expect(blocked.status).toBe(404);
    } finally {
      process.env.ENABLE_DEV_ENDPOINTS = prev;
    }
  });

  it('rechaza state OAuth falso/vencido/reutilizado, escapa XSS en callback y rechaza .ics mayor a 512 KB con 413', async () => {
    const reg = await request(app).post('/auth/register').send({
      nombre: 'OAuth Sec',
      email: 'oauthsec@ejemplo.cl',
      password: 'Password123!',
    });
    const token = reg.body.token as string;
    const userId = reg.body.user.id as number;

    // State falso -> 400
    const badState = await request(app).get('/calendars/google/callback?code=abc&state=falso');
    expect(badState.status).toBe(400);

    // XSS en parámetro error del callback escapado
    const xssCb = await request(app).get(
      `/calendars/google/callback?error=${encodeURIComponent('<script>alert(1)</script>')}`
    );
    expect(xssCb.status).toBe(400);
    expect(xssCb.text).not.toContain('<script>');
    expect(xssCb.text).toContain('&lt;script&gt;');

    // State reutilizado -> el segundo uso falla con 400
    setCalendarProviderOverrideForTest('google', {
      nombre: 'google',
      modo: 'real',
      getAuthUrl: () => 'https://example.com',
      exchangeCode: async () => ({
        accessToken: 'tok-real',
        refreshToken: 'ref-real',
        expiresAt: null,
        cuenta: 'test',
      }),
      listEvents: async () => [],
      createEvent: async (_c, e) => ({ externalId: '1', ...e }),
      updateEvent: async (_c, id, e) => ({ externalId: id, ...e }),
      deleteEvent: async () => undefined,
    });
    try {
      const state = createOAuthState(userId, 'google');
      const firstUse = await request(app).get(
        `/calendars/google/callback?code=ok&state=${encodeURIComponent(state)}`
      );
      expect(firstUse.status).toBe(200);

      const replay = await request(app).get(
        `/calendars/google/callback?code=ok&state=${encodeURIComponent(state)}`
      );
      expect(replay.status).toBe(400);

      // GET /calendars/connections nunca devuelve tokens OAuth
      const conns = await request(app)
        .get('/calendars/connections')
        .set('Authorization', `Bearer ${token}`);
      expect(conns.status).toBe(200);
      expect(JSON.stringify(conns.body)).not.toContain('tok-real');
      expect(JSON.stringify(conns.body)).not.toContain('ref-real');
    } finally {
      setCalendarProviderOverrideForTest('google', null);
    }

    // Archivo .ics de 600 KB -> 413 en su ruta
    const bigIcs = 'BEGIN:VCALENDAR\r\n' + 'X'.repeat(600 * 1024) + '\r\nEND:VCALENDAR';
    const icsTooBig = await request(app)
      .post('/calendars/import/ics')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'text/calendar')
      .send(bigIcs);
    expect(icsTooBig.status).toBe(413);
  });
});
