import http from 'http';
import { AddressInfo } from 'net';
import request from 'supertest';
import WebSocket from 'ws';
import { createApp } from '../src/app';
import { attachRealtime, AttachedRealtime } from '../src/services/realtime/server';
import { realtimeHub } from '../src/services/realtime/hub';
import { closeTestPool, ensureTestDatabase, resetDatabase } from './helpers/db';

const app = createApp({ authRateLimitMax: 100 });

let server: http.Server;
let realtime: AttachedRealtime;
let wsUrl: string;

function connectWs(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

function waitForClose(ws: WebSocket): Promise<{ code: number; reason: string }> {
  return new Promise((resolve) => {
    if (ws.readyState === WebSocket.CLOSED) {
      resolve({ code: 1006, reason: '' });
      return;
    }
    ws.once('close', (code, reason) => resolve({ code, reason: reason.toString('utf8') }));
  });
}

function waitForMessage(
  ws: WebSocket,
  predicate: (msg: Record<string, unknown>) => boolean,
  timeoutMs = 3000
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', onMsg);
      reject(new Error('Tiempo de espera agotado esperando mensaje WebSocket.'));
    }, timeoutMs);

    const onMsg = (raw: WebSocket.RawData) => {
      const parsed = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
      if (predicate(parsed)) {
        clearTimeout(timer);
        ws.off('message', onMsg);
        resolve(parsed);
      }
    };
    ws.on('message', onMsg);
  });
}

async function openAuthedSocket(token: string): Promise<WebSocket> {
  const ws = await connectWs();
  const okPromise = waitForMessage(ws, (m) => m.type === 'auth.ok');
  ws.send(JSON.stringify({ type: 'auth', token }));
  await okPromise;
  return ws;
}

async function registerUser(nombre: string, email: string) {
  const res = await request(app).post('/auth/register').send({
    nombre,
    email,
    password: 'Password123!',
  });
  return { token: res.body.token as string, user: res.body.user as { id: number } };
}

beforeAll(async () => {
  await ensureTestDatabase();
  server = http.createServer(app);
  realtime = attachRealtime(server, { authTimeoutMs: 300, heartbeatMs: 60000 });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address() as AddressInfo;
  wsUrl = `ws://127.0.0.1:${addr.port}/realtime`;
});

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await realtime.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeTestPool();
});

describe('Tiempo real por WebSocket (/realtime)', () => {
  it('cierra con 4401 si no se autentica a tiempo, si el token es inválido o usa alg: "none"', async () => {
    // Sin auth (timeout)
    const wsNoAuth = await connectWs();
    const noAuthClosed = await waitForClose(wsNoAuth);
    expect(noAuthClosed.code).toBe(4401);

    // Token inválido
    const wsBad = await connectWs();
    const badClose = waitForClose(wsBad);
    wsBad.send(JSON.stringify({ type: 'auth', token: 'invalido.jwt.token' }));
    expect((await badClose).code).toBe(4401);

    // alg: none
    const u1 = await registerUser('Luis', 'luis@ejemplo.cl');
    const h = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const p = Buffer.from(JSON.stringify({ sub: String(u1.user.id) })).toString('base64url');
    const wsNone = await connectWs();
    const noneClose = waitForClose(wsNone);
    wsNone.send(JSON.stringify({ type: 'auth', token: `${h}.${p}.` }));
    expect((await noneClose).code).toBe(4401);
  });

  it('cierra con 4400 ante JSON inválido o mensaje mayor a 4 KB', async () => {
    const u1 = await registerUser('Luis', 'luis@ejemplo.cl');

    const wsJson = await openAuthedSocket(u1.token);
    const jsonClose = waitForClose(wsJson);
    wsJson.send('{roto');
    expect((await jsonClose).code).toBe(4400);

    const wsBig = await openAuthedSocket(u1.token);
    const bigClose = waitForClose(wsBig);
    wsBig.send(JSON.stringify({ type: 'ping', relleno: 'x'.repeat(5000) }));
    expect((await bigClose).code).toBe(4400);
  });

  it('permite hasta 5 conexiones por usuario y cierra la más antigua con 4409 al abrir la sexta', async () => {
    const u1 = await registerUser('Luis', 'luis@ejemplo.cl');
    const sockets: WebSocket[] = [];

    for (let i = 0; i < 5; i += 1) {
      sockets.push(await openAuthedSocket(u1.token));
    }

    const oldestClose = waitForClose(sockets[0]);
    const sixth = await openAuthedSocket(u1.token);
    sockets.push(sixth);

    expect((await oldestClose).code).toBe(4409);
    expect(realtimeHub.getConnectionCount(u1.user.id)).toBe(5);

    for (const s of sockets.slice(1)) {
      const closed = waitForClose(s);
      s.close();
      await closed;
    }

    // Esperar a que el servidor procese el cierre de los últimos sockets
    const deadline = Date.now() + 500;
    while (realtimeHub.getConnectionCount(u1.user.id) > 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 15));
    }
    expect(realtimeHub.getConnectionCount(u1.user.id)).toBe(0);
  });

  it('difunde eventos CRUD, estado y RSVP a todas las sesiones del usuario con seq incremental y aísla otros usuarios', async () => {
    const owner = await registerUser('Dueño', 'dueno@ejemplo.cl');
    const stranger = await registerUser('Ajeno', 'ajeno@ejemplo.cl');

    const wsOwner1 = await openAuthedSocket(owner.token);
    const wsOwner2 = await openAuthedSocket(owner.token);
    const wsStranger = await openAuthedSocket(stranger.token);

    const strangerMessages: unknown[] = [];
    wsStranger.on('message', (raw) => {
      strangerMessages.push(JSON.parse(raw.toString('utf8')));
    });

    const start = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const end = new Date(Date.now() + 26 * 3600 * 1000).toISOString();

    // 1. event.created
    const pCreated1 = waitForMessage(wsOwner1, (m) => m.type === 'event.created');
    const pCreated2 = waitForMessage(wsOwner2, (m) => m.type === 'event.created');
    const created = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ titulo: 'Evento privado RT', visibilidad: 'privado', startsAt: start, endsAt: end });
    const eventId = created.body.event.id;

    const mCreated1 = await pCreated1;
    const mCreated2 = await pCreated2;
    expect(mCreated1.seq).toBe(1);
    expect(mCreated2.seq).toBe(1);

    // 2. event.updated
    const pUpdated = waitForMessage(wsOwner2, (m) => m.type === 'event.updated');
    await request(app)
      .patch(`/events/${eventId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ titulo: 'Evento editado RT' });
    const mUpdated = await pUpdated;
    expect(mUpdated.seq).toBe(2);

    // 3. event.status_changed
    const pStatus = waitForMessage(wsOwner2, (m) => m.type === 'event.status_changed');
    await request(app)
      .post(`/events/${eventId}/status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ estado: 'publicado' });
    const mStatus = await pStatus;
    expect(mStatus.seq).toBe(3);

    // 4. attendance.updated
    const pAtt = waitForMessage(wsOwner2, (m) => m.type === 'attendance.updated');
    await request(app)
      .put(`/events/${eventId}/attendance`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ estado: 'asistire' });
    const mAtt = await pAtt;
    expect(mAtt.seq).toBe(4);

    // 5. event.deleted
    const pDel = waitForMessage(wsOwner2, (m) => m.type === 'event.deleted');
    await request(app)
      .delete(`/events/${eventId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    const mDel = await pDel;
    expect(mDel.seq).toBe(5);

    // El usuario ajeno no debe haber recibido ningún mensaje de eventos privados ajenos
    expect(strangerMessages).toEqual([]);

    wsOwner1.close();
    wsOwner2.close();
    wsStranger.close();
    await Promise.all([waitForClose(wsOwner1), waitForClose(wsOwner2), waitForClose(wsStranger)]);
  });

  it('notifica por tiempo real al asistente cuando un evento pasa a suspendido', async () => {
    const owner = await registerUser('Dueño Susp', 'dueno-rt-susp@ejemplo.cl');
    const attendee = await registerUser('Asistente Susp', 'att-rt-susp@ejemplo.cl');

    const wsAttendee = await openAuthedSocket(attendee.token);
    const start = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const end = new Date(Date.now() + 26 * 3600 * 1000).toISOString();

    const created = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ titulo: 'Evento RT suspendible', visibilidad: 'publico', startsAt: start, endsAt: end });
    const eventId = created.body.event.id as number;

    await request(app)
      .post(`/events/${eventId}/status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ estado: 'publicado' });

    await request(app)
      .put(`/events/${eventId}/attendance`)
      .set('Authorization', `Bearer ${attendee.token}`)
      .send({ estado: 'asistire' });

    const pSuspended = waitForMessage(
      wsAttendee,
      (m) =>
        m.type === 'event.status_changed' &&
        (m.data as { event?: { estado?: string } } | undefined)?.event?.estado === 'suspendido'
    );

    const suspRes = await request(app)
      .post(`/events/${eventId}/status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ estado: 'suspendido' });
    expect(suspRes.status).toBe(200);

    const msg = await pSuspended;
    expect(msg.type).toBe('event.status_changed');

    wsAttendee.close();
    await waitForClose(wsAttendee);
  });
});
