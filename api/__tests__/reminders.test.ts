import request from 'supertest';
import { createApp } from '../src/app';
import { pool } from '../src/db/pool';
import { SimulatedPushClient } from '../src/services/push';
import {
  buildReminderDedupeKey,
  formatReminderRemainingText,
  runReminderTick,
} from '../src/services/reminderScheduler';
import { closeTestPool, ensureTestDatabase, resetDatabase } from './helpers/db';

const app = createApp({ authRateLimitMax: 100 });

async function registerUser(
  nombre: string,
  email: string,
  opts?: { premium?: boolean; pushToken?: string }
) {
  const res = await request(app).post('/auth/register').send({
    nombre,
    email,
    password: 'Password123!',
  });
  const token = res.body.token as string;
  const userId = res.body.user.id as number;

  if (opts?.premium) {
    await request(app)
      .put('/users/me/plan')
      .set('Authorization', `Bearer ${token}`)
      .send({ plan: 'premium' });
  }

  if (opts?.pushToken) {
    await request(app)
      .post('/devices')
      .set('Authorization', `Bearer ${token}`)
      .send({
        expoPushToken: opts.pushToken,
        deviceId: `dev-${userId}`,
        plataforma: 'android',
      });
  }

  return { token, userId };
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

describe('Planificador de recordatorios (reminderScheduler.ts)', () => {
  it('envía recordatorios a 24 h, 1 h y 15 min para premium, solo 1 para free, sin duplicar en ejecuciones repetidas o concurrentes', async () => {
    const push = new SimulatedPushClient();
    const owner = await registerUser('Premium', 'prem@ejemplo.cl', {
      premium: true,
      pushToken: 'ExponentPushToken[owner-prem]',
    });
    const attendee = await registerUser('Free', 'free@ejemplo.cl', {
      premium: false,
      pushToken: 'ExponentPushToken[guest-free]',
    });

    const eventStart = new Date('2026-12-20T18:00:00.000Z');
    const eventEnd = new Date('2026-12-20T20:00:00.000Z');

    const ev = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        titulo: 'Evento recordatorios',
        visibilidad: 'publico',
        startsAt: eventStart.toISOString(),
        endsAt: eventEnd.toISOString(),
      });
    const eventId = ev.body.event.id as number;

    await request(app)
      .post(`/events/${eventId}/status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ estado: 'publicado' });

    // Owner (premium): 24h, 1h, 15m
    await request(app)
      .put(`/events/${eventId}/reminders`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ minutos: [1440, 60, 15] });

    // Attendee (free): guarda 1 antelación (60 min)
    const prefRes = await request(app)
      .patch('/users/me/preferences')
      .set('Authorization', `Bearer ${attendee.token}`)
      .send({ recordatoriosMin: [60] });
    expect(prefRes.status).toBe(200);
    await request(app)
      .put(`/events/${eventId}/attendance`)
      .set('Authorization', `Bearer ${attendee.token}`)
      .send({ estado: 'asistire' });

    // A 24 h antes: solo se dispara el de 1440 min del dueño premium
    const t24h = new Date(eventStart.getTime() - 24 * 60 * 1000 * 60);
    const [r1a, r1b] = await Promise.all([
      runReminderTick({ now: t24h, push }),
      runReminderTick({ now: t24h, push }),
    ]);
    expect(r1a.creadas + r1b.creadas).toBe(1);

    // Ejecutar de nuevo no duplica
    const dup = await runReminderTick({ now: t24h, push });
    expect(dup.creadas).toBe(0);

    // A 55 min antes (ventana de gracia de 1h): dueño (60m) + asistente free (60m)
    const t55m = new Date(eventStart.getTime() - 55 * 60 * 1000);
    const r55 = await runReminderTick({ now: t55m, push });
    expect(r55.creadas).toBe(2);
    expect(r55.enviadas).toBe(2);

    // A 15 min antes: solo el dueño premium (free solo usa 1 antelación)
    const t15m = new Date(eventStart.getTime() - 15 * 60 * 1000);
    const r15 = await runReminderTick({ now: t15m, push });
    expect(r15.creadas).toBe(1);
    expect(r15.enviadas).toBe(1);

    // Si cambia la fecha del evento, cambia el dedupe_key y vuelve a generarse
    const newStart = new Date('2026-12-21T18:00:00.000Z');
    const newEnd = new Date('2026-12-21T20:00:00.000Z');
    await request(app)
      .patch(`/events/${eventId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ startsAt: newStart.toISOString(), endsAt: newEnd.toISOString() });

    const rMoved = await runReminderTick({
      now: new Date(newStart.getTime() - 15 * 60 * 1000),
      push,
    });
    // Al estar vencidas las 3 del dueño a la vez, se envía solo la más cercana (15 min) + 1 del asistente
    expect(rMoved.creadas).toBe(2);
    expect(rMoved.enviadas).toBe(2);
  });

  it('respeta horas de silencio (cruzando medianoche) pasando de diferida a enviada al salir del silencio, canal apagado y push_activado=false', async () => {
    const push = new SimulatedPushClient();
    const u1 = await registerUser('Silencio', 'sil@ejemplo.cl', {
      pushToken: 'ExponentPushToken[sil-user]',
    });

    // Zona UTC para control exacto de reloj; silencio de 22:00 a 07:00
    await request(app)
      .patch('/users/me/preferences')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        zonaHoraria: 'UTC',
        silencioDesde: '22:00',
        silencioHasta: '07:00',
        recordatoriosMin: [120],
      });

    // Evento a las 08:00 UTC -> recordatorio 2h antes cae a las 06:00 UTC (dentro del silencio)
    const ev = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        titulo: 'Desayuno de equipo',
        startsAt: '2026-12-20T08:00:00.000Z',
        endsAt: '2026-12-20T09:00:00.000Z',
      });
    await request(app)
      .post(`/events/${ev.body.event.id}/status`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ estado: 'publicado' });

    const tickSilent = await runReminderTick({ now: new Date('2026-12-20T06:15:00.000Z'), push });
    expect(tickSilent.creadas).toBe(1);
    expect(tickSilent.enviadas).toBe(0);

    let row = await pool.query<{ push_estado: string }>(
      `SELECT push_estado FROM notifications WHERE user_id = $1`,
      [u1.userId]
    );
    expect(row.rows[0].push_estado).toBe('diferida');

    // A las 07:10 UTC ya salió del silencio y el evento aún no empieza -> se envía
    const tickAwake = await runReminderTick({ now: new Date('2026-12-20T07:10:00.000Z'), push });
    expect(tickAwake.enviadas).toBe(1);

    row = await pool.query<{ push_estado: string }>(
      `SELECT push_estado FROM notifications WHERE user_id = $1`,
      [u1.userId]
    );
    expect(row.rows[0].push_estado).toBe('enviada');

    // push_activado=false crea la notificación en el centro con push_estado='omitida'
    const u2 = await registerUser('SinPush', 'sinpush@ejemplo.cl', {
      pushToken: 'ExponentPushToken[sin-push]',
    });
    await request(app)
      .patch('/users/me/preferences')
      .set('Authorization', `Bearer ${u2.token}`)
      .send({ pushActivado: false, recordatoriosMin: [60] });
    const ev2 = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u2.token}`)
      .send({
        titulo: 'Solo centro',
        startsAt: '2026-12-20T12:00:00.000Z',
        endsAt: '2026-12-20T13:00:00.000Z',
      });
    await request(app)
      .post(`/events/${ev2.body.event.id}/status`)
      .set('Authorization', `Bearer ${u2.token}`)
      .send({ estado: 'publicado' });

    const rNoPush = await runReminderTick({ now: new Date('2026-12-20T11:30:00.000Z'), push });
    expect(rNoPush.creadas).toBe(1);
    expect(rNoPush.enviadas).toBe(0);

    const row2 = await pool.query<{ push_estado: string }>(
      `SELECT push_estado FROM notifications WHERE user_id = $1`,
      [u2.userId]
    );
    expect(row2.rows[0].push_estado).toBe('omitida');

    // Canal de recordatorios apagado -> no crea notificación
    const u3 = await registerUser('SinCanal', 'sincanal@ejemplo.cl', {
      pushToken: 'ExponentPushToken[sin-canal]',
    });
    await request(app)
      .patch('/users/me/preferences')
      .set('Authorization', `Bearer ${u3.token}`)
      .send({ canalRecordatorios: false, recordatoriosMin: [60] });
    const ev3 = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u3.token}`)
      .send({
        titulo: 'Canal apagado',
        startsAt: '2026-12-20T15:00:00.000Z',
        endsAt: '2026-12-20T16:00:00.000Z',
      });
    await request(app)
      .post(`/events/${ev3.body.event.id}/status`)
      .set('Authorization', `Bearer ${u3.token}`)
      .send({ estado: 'publicado' });

    const rOff = await runReminderTick({ now: new Date('2026-12-20T14:30:00.000Z'), push });
    expect(rOff.creadas).toBe(0);
  });

  it('no notifica eventos en borrador, cancelados, finalizados ni ya iniciados', async () => {
    const push = new SimulatedPushClient();
    const u1 = await registerUser('Dueño', 'd@ejemplo.cl', {
      pushToken: 'ExponentPushToken[dueno-1]',
    });

    // Borrador
    await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        titulo: 'En borrador',
        startsAt: '2026-12-20T12:00:00.000Z',
        endsAt: '2026-12-20T13:00:00.000Z',
      });

    // Cancelado
    const cancelEv = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        titulo: 'Cancelado',
        startsAt: '2026-12-20T12:00:00.000Z',
        endsAt: '2026-12-20T13:00:00.000Z',
      });
    await request(app)
      .post(`/events/${cancelEv.body.event.id}/status`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ estado: 'cancelado' });

    // Ya iniciado
    const startedEv = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        titulo: 'Ya inició',
        startsAt: '2026-12-20T10:00:00.000Z',
        endsAt: '2026-12-20T13:00:00.000Z',
      });
    await request(app)
      .post(`/events/${startedEv.body.event.id}/status`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ estado: 'publicado' });

    const tick = await runReminderTick({ now: new Date('2026-12-20T11:30:00.000Z'), push });
    expect(tick.creadas).toBe(0);
    expect(tick.enviadas).toBe(0);

    // Evento suspendido tampoco genera recordatorios
    const suspEv = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        titulo: 'Evento suspendido',
        startsAt: '2026-12-20T12:00:00.000Z',
        endsAt: '2026-12-20T13:00:00.000Z',
      });
    await request(app)
      .post(`/events/${suspEv.body.event.id}/status`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ estado: 'publicado' });
    await request(app)
      .post(`/events/${suspEv.body.event.id}/status`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ estado: 'suspendido' });

    const tickSusp = await runReminderTick({ now: new Date('2026-12-20T11:30:00.000Z'), push });
    expect(tickSusp.creadas).toBe(0);
    expect(tickSusp.enviadas).toBe(0);
  });

  it('arma el texto del recordatorio con el tiempo real restante en la zona horaria del usuario y omite antelaciones atrasadas redundantes', async () => {
    // 1. Verificación directa de formatos según tiempo real restante
    expect(
      formatReminderRemainingText(
        '2026-12-20T18:00:00.000Z',
        new Date('2026-12-20T17:10:00.000Z'),
        'America/Santiago'
      )
    ).toBe('en 50 minutos');
    expect(
      formatReminderRemainingText(
        '2026-12-20T18:00:00.000Z',
        new Date('2026-12-20T17:00:00.000Z'),
        'America/Santiago'
      )
    ).toBe('en 1 hora');
    expect(
      formatReminderRemainingText(
        '2026-12-20T18:00:00.000Z',
        new Date('2026-12-20T16:00:00.000Z'),
        'America/Santiago'
      )
    ).toBe('en 2 horas');
    // 2026-12-20T18:00:00Z = 15:00 en America/Santiago (UTC-3 en diciembre)
    expect(
      formatReminderRemainingText(
        '2026-12-20T18:00:00.000Z',
        new Date('2026-12-19T18:00:00.000Z'),
        'America/Santiago'
      )
    ).toBe('mañana a las 15:00');
    expect(
      formatReminderRemainingText(
        '2026-12-22T18:00:00.000Z',
        new Date('2026-12-19T18:00:00.000Z'),
        'America/Santiago'
      )
    ).toBe('el 22-12 a las 15:00');

    // 2. Recordatorio de 24h que se dispara tarde (cuando faltan 50 min) debe decir "en 50 minutos"
    const push = new SimulatedPushClient();
    const owner = await registerUser('Atrasado', 'atrasado@ejemplo.cl', {
      premium: true,
      pushToken: 'ExponentPushToken[atrasado-1]',
    });

    await request(app)
      .patch('/users/me/preferences')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ zonaHoraria: 'America/Santiago', recordatoriosMin: [1440] });

    const ev1Start = new Date('2026-12-20T18:00:00.000Z');
    const ev1 = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        titulo: 'Charla vespertina',
        startsAt: ev1Start.toISOString(),
        endsAt: '2026-12-20T20:00:00.000Z',
      });
    const ev1Id = ev1.body.event.id as number;
    await request(app)
      .post(`/events/${ev1Id}/status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ estado: 'publicado' });

    const tickLate = await runReminderTick({
      now: new Date(ev1Start.getTime() - 50 * 60 * 1000),
      push,
    });
    expect(tickLate.creadas).toBe(1);
    expect(tickLate.enviadas).toBe(1);
    expect(push.getRecordedMessages()[0].body).toBe('Tu evento comienza en 50 minutos.');

    // 3. Si varias antelaciones están vencidas a la vez ([1440, 60, 15] faltando 10 min),
    //    solo se envía la más cercana (15) y 1440/60 quedan marcadas como omitidas con su dedupe_key exacto
    const ev2Start = new Date('2026-12-21T18:00:00.000Z');
    const ev2 = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        titulo: 'Evento multi vencido',
        startsAt: ev2Start.toISOString(),
        endsAt: '2026-12-21T20:00:00.000Z',
      });
    const ev2Id = ev2.body.event.id as number;
    await request(app)
      .post(`/events/${ev2Id}/status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ estado: 'publicado' });
    await request(app)
      .put(`/events/${ev2Id}/reminders`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ minutos: [1440, 60, 15] });

    const sentBefore = push.getRecordedMessages().length;
    const tickMulti = await runReminderTick({
      now: new Date(ev2Start.getTime() - 10 * 60 * 1000),
      push,
    });
    expect(tickMulti.creadas).toBe(1);
    expect(tickMulti.enviadas).toBe(1);
    const recorded = push.getRecordedMessages();
    expect(recorded.length).toBe(sentBefore + 1);
    expect(recorded[recorded.length - 1].body).toBe('Tu evento comienza en 10 minutos.');

    const rows = await pool.query<{ dedupe_key: string; push_estado: string }>(
      `SELECT dedupe_key, push_estado FROM notifications WHERE event_id = $1 AND user_id = $2`,
      [ev2Id, owner.userId]
    );
    const byKey = new Map(rows.rows.map((r) => [r.dedupe_key, r.push_estado]));
    expect(byKey.get(buildReminderDedupeKey(ev2Id, 15, ev2Start))).toBe('enviada');
    expect(byKey.get(buildReminderDedupeKey(ev2Id, 60, ev2Start))).toBe('omitida');
    expect(byKey.get(buildReminderDedupeKey(ev2Id, 1440, ev2Start))).toBe('omitida');

    // En un tick siguiente no vuelve a enviar nada
    const tickNext = await runReminderTick({
      now: new Date(ev2Start.getTime() - 5 * 60 * 1000),
      push,
    });
    expect(tickNext.creadas).toBe(0);
    expect(tickNext.enviadas).toBe(0);
  });

  it('si un usuario free tiene varias antelaciones heredadas en BD, aplica la más cercana', async () => {
    const push = new SimulatedPushClient();
    const freeUser = await registerUser('Heredado', 'heredado@ejemplo.cl', {
      premium: false,
      pushToken: 'ExponentPushToken[free-legacy]',
    });

    // Simular preferencias heredadas en BD sin migrar aún
    await pool.query(
      `UPDATE user_preferences SET recordatorios_min = $1 WHERE user_id = $2`,
      [[1440, 60, 15], freeUser.userId]
    );

    const start = new Date('2026-12-22T18:00:00.000Z');
    const ev = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${freeUser.token}`)
      .send({
        titulo: 'Evento free heredado',
        startsAt: start.toISOString(),
        endsAt: '2026-12-22T20:00:00.000Z',
      });
    const evId = ev.body.event.id as number;
    await request(app)
      .post(`/events/${evId}/status`)
      .set('Authorization', `Bearer ${freeUser.token}`)
      .send({ estado: 'publicado' });

    // A 1 hora antes NO debe dispararse porque su antelación efectiva es la más cercana (15 min)
    const tick1h = await runReminderTick({
      now: new Date(start.getTime() - 60 * 60 * 1000),
      push,
    });
    expect(tick1h.creadas).toBe(0);

    // A 15 min antes SÍ se dispara
    const tick15m = await runReminderTick({
      now: new Date(start.getTime() - 15 * 60 * 1000),
      push,
    });
    expect(tick15m.creadas).toBe(1);
    expect(tick15m.enviadas).toBe(1);
  });
});
