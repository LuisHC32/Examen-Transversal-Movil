import request from 'supertest';
import { createApp } from '../src/app';
import { pool } from '../src/db/pool';
import { dispatchNotification } from '../src/services/notificationDispatcher';
import { ExpoPushClient, PushClient, PushMessage } from '../src/services/push';
import { runReminderTick } from '../src/services/reminderScheduler';
import { closeTestPool, ensureTestDatabase, resetDatabase } from './helpers/db';

const app = createApp({ authRateLimitMax: 100 });

async function registerUser(nombre: string, email: string) {
  const res = await request(app).post('/auth/register').send({
    nombre,
    email,
    password: 'Password123!',
  });
  return { token: res.body.token as string, userId: res.body.user.id as number };
}

beforeAll(async () => {
  await ensureTestDatabase();
});

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeTestPool();
});

describe('Dispositivos y cliente Expo Push (push.test.ts)', () => {
  it('valida formato de token, hace upsert sin duplicar, reasigna entre usuarios y elimina con DELETE', async () => {
    const u1 = await registerUser('Uno', 'u1@ejemplo.cl');
    const u2 = await registerUser('Dos', 'u2@ejemplo.cl');

    // Formato inválido -> 400
    const bad = await request(app)
      .post('/devices')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ expoPushToken: 'token-invalido', deviceId: 'dev-1', plataforma: 'android' });
    expect(bad.status).toBe(400);

    // Registro válido
    const ok1 = await request(app)
      .post('/devices')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        expoPushToken: 'ExponentPushToken[abc123xyz]',
        deviceId: 'dev-1',
        plataforma: 'android',
        nombre: 'Pixel',
      });
    expect(ok1.status).toBe(200);

    // Repetir upsert no duplica
    await request(app)
      .post('/devices')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        expoPushToken: 'ExponentPushToken[abc123xyz]',
        deviceId: 'dev-1',
        plataforma: 'android',
      });

    let rows = await pool.query('SELECT user_id FROM device_tokens');
    expect(rows.rowCount).toBe(1);

    // Otro usuario con el mismo token lo reasigna al usuario 2
    await request(app)
      .post('/devices')
      .set('Authorization', `Bearer ${u2.token}`)
      .send({
        expoPushToken: 'ExponentPushToken[abc123xyz]',
        deviceId: 'dev-1',
        plataforma: 'android',
      });

    rows = await pool.query<{ user_id: number }>('SELECT user_id FROM device_tokens');
    expect(rows.rowCount).toBe(1);
    expect(rows.rows[0].user_id).toBe(u2.userId);

    // Usuario 1 no puede borrar el dispositivo del usuario 2
    await request(app).delete('/devices/dev-1').set('Authorization', `Bearer ${u1.token}`);
    rows = await pool.query('SELECT user_id FROM device_tokens');
    expect(rows.rowCount).toBe(1);

    // Usuario 2 sí elimina su dispositivo
    const del = await request(app)
      .delete('/devices/dev-1')
      .set('Authorization', `Bearer ${u2.token}`);
    expect(del.status).toBe(204);
    rows = await pool.query('SELECT user_id FROM device_tokens');
    expect(rows.rowCount).toBe(0);
  });

  it('ExpoPushClient envía lotes de hasta 100 con Authorization y detecta DeviceNotRegistered borrando el token', async () => {
    const u1 = await registerUser('Lote', 'lote@ejemplo.cl');
    const u2 = await registerUser('Otro', 'otro@ejemplo.cl');

    await request(app)
      .post('/devices')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        expoPushToken: 'ExponentPushToken[muerto-1]',
        deviceId: 'dev-muerto',
        plataforma: 'android',
      });
    await request(app)
      .post('/devices')
      .set('Authorization', `Bearer ${u2.token}`)
      .send({
        expoPushToken: 'ExponentPushToken[ajeno-2]',
        deviceId: 'dev-ajeno',
        plataforma: 'ios',
      });

    const batchSizes: number[] = [];
    const seenHeaders: Array<Record<string, string>> = [];
    const fakeFetch = jest.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as PushMessage[];
      batchSizes.push(body.length);
      seenHeaders.push((init?.headers ?? {}) as Record<string, string>);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: body.map((m) =>
            m.to === 'ExponentPushToken[muerto-1]'
              ? { status: 'error', details: { error: 'DeviceNotRegistered' } }
              : { status: 'ok' }
          ),
        }),
      };
    });

    const client = new ExpoPushClient({
      pushUrl: 'https://exp.host/--/api/v2/push/send',
      accessToken: 'expo-secret-token',
      fetchFn: fakeFetch as unknown as typeof fetch,
    });

    // Probar lote de 120 mensajes -> 100 + 20
    const many: PushMessage[] = Array.from({ length: 120 }, (_, i) => ({
      to: `ExponentPushToken[bulk-${i}]`,
      title: 'Título',
      body: 'Cuerpo',
      data: { tipo: 'prueba', eventId: null, dedupeKey: `k-${i}` },
      channelId: 'recordatorios',
      sound: 'default',
    }));
    const bulkRes = await client.send(many);
    expect(bulkRes.sentCount).toBe(120);
    expect(batchSizes).toEqual([100, 20]);
    expect(seenHeaders[0].Authorization).toBe('Bearer expo-secret-token');

    // Enviar notificación al usuario 1: no debe tocar el token de u2 y debe borrar el token muerto
    fakeFetch.mockClear();
    await dispatchNotification({
      userId: u1.userId,
      eventId: null,
      tipo: 'prueba',
      titulo: 'Prueba',
      cuerpo: 'Mensaje',
      dedupeKey: 'prueba-muerto-1',
      push: client,
    });

    const sentPayload = JSON.parse(String(fakeFetch.mock.calls[0][1]?.body)) as PushMessage[];
    expect(sentPayload).toHaveLength(1);
    expect(sentPayload[0].to).toBe('ExponentPushToken[muerto-1]');
    expect(sentPayload[0].data.dedupeKey).toBe('prueba-muerto-1');
    expect(sentPayload[0].channelId).toBe('recordatorios');

    // Token muerto borrado, token ajeno intacto
    const remaining = await pool.query<{ expo_push_token: string }>(
      'SELECT expo_push_token FROM device_tokens'
    );
    expect(remaining.rows.map((r) => r.expo_push_token)).toEqual(['ExponentPushToken[ajeno-2]']);
  });

  it('reintenta envíos fallidos con push_estado="error" hasta un máximo de 3 intentos', async () => {
    const u1 = await registerUser('Retry', 'retry@ejemplo.cl');
    await request(app)
      .post('/devices')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        expoPushToken: 'ExponentPushToken[retry-1]',
        deviceId: 'dev-retry',
        plataforma: 'android',
      });

    let calls = 0;
    const failingPush: PushClient = {
      async send(messages) {
        calls += 1;
        return {
          sentCount: 0,
          unregisteredTokens: [],
          failedTokens: messages.map((m) => m.to),
        };
      },
    };

    // Intento 1 (fallo inicial)
    await dispatchNotification({
      userId: u1.userId,
      eventId: null,
      tipo: 'prueba',
      titulo: 'Prueba fallo',
      cuerpo: 'Cuerpo',
      dedupeKey: 'retry-key-1',
      push: failingPush,
    });
    expect(calls).toBe(1);

    // Ticks siguientes reintentan hasta llegar a 3 y luego se detienen
    await runReminderTick({ push: failingPush });
    await runReminderTick({ push: failingPush });
    await runReminderTick({ push: failingPush });

    expect(calls).toBe(3);

    const row = await pool.query<{ push_estado: string; push_intentos: number }>(
      `SELECT push_estado, push_intentos FROM notifications WHERE dedupe_key = 'retry-key-1'`
    );
    expect(row.rows[0]).toEqual({ push_estado: 'error', push_intentos: 3 });
  });
});
