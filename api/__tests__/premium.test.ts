import express from 'express';
import request from 'supertest';
import { createApp } from '../src/app';
import { pool } from '../src/db/pool';
import { requireAuth } from '../src/middleware/requireAuth';
import { requirePremium } from '../src/middleware/requirePremium';
import { closeTestPool, ensureTestDatabase, resetDatabase } from './helpers/db';

const app = createApp({ authRateLimitMax: 100 });

beforeAll(async () => {
  await ensureTestDatabase();
});

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeTestPool();
});

describe('Planes free y premium', () => {
  it('requirePremium bloquea usuarios free con 403 PREMIUM_REQUERIDO y permite premium', async () => {
    const testApp = express();
    testApp.use(express.json());
    testApp.get('/solo-premium', requireAuth, requirePremium, (_req, res) => {
      res.status(200).json({ ok: true });
    });

    const reg = await request(app).post('/auth/register').send({
      nombre: 'Usuario Free',
      email: 'free@ejemplo.cl',
      password: 'Password123!',
    });
    const token = reg.body.token as string;

    const blocked = await request(testApp)
      .get('/solo-premium')
      .set('Authorization', `Bearer ${token}`);
    expect(blocked.status).toBe(403);
    expect(blocked.body).toEqual({
      error: 'Esta función es solo para el plan premium.',
      codigo: 'PREMIUM_REQUERIDO',
    });

    // Subir a premium mediante endpoint demo
    const upgraded = await request(app)
      .put('/users/me/plan')
      .set('Authorization', `Bearer ${token}`)
      .send({ plan: 'premium' });
    expect(upgraded.status).toBe(200);
    expect(upgraded.body.plan).toBe('premium');

    const allowed = await request(testApp)
      .get('/solo-premium')
      .set('Authorization', `Bearer ${token}`);
    expect(allowed.status).toBe(200);
    expect(allowed.body).toEqual({ ok: true });
  });

  it('refleja las capacidades del plan en el perfil y desactiva auto_sync al bajar a free', async () => {
    const reg = await request(app).post('/auth/register').send({
      nombre: 'Usuario Demo',
      email: 'demo@ejemplo.cl',
      password: 'Password123!',
    });
    const token = reg.body.token as string;
    const userId = reg.body.user.id as number;

    const freeProfile = await request(app)
      .get('/users/me/profile')
      .set('Authorization', `Bearer ${token}`);
    expect(freeProfile.status).toBe(200);
    expect(freeProfile.body.capacidades).toMatchObject({
      cambioPlanDemo: true,
      maxRecordatoriosPorEvento: 1,
      maxCalendarios: 1,
      autoSyncCalendario: false,
      exportacionMasivaIcs: false,
      maxRecomendaciones: 3,
    });

    await request(app)
      .put('/users/me/plan')
      .set('Authorization', `Bearer ${token}`)
      .send({ plan: 'premium' });

    const premiumProfile = await request(app)
      .get('/users/me/profile')
      .set('Authorization', `Bearer ${token}`);
    expect(premiumProfile.body.capacidades).toMatchObject({
      maxRecordatoriosPorEvento: null,
      maxCalendarios: 2,
      autoSyncCalendario: true,
      exportacionMasivaIcs: true,
      maxRecomendaciones: 10,
    });

    // Simular conexión con auto_sync activo
    await pool.query(
      `INSERT INTO calendar_connections (user_id, provider, modo, auto_sync)
       VALUES ($1, 'google', 'sandbox', true)`,
      [userId]
    );

    // Bajar a free debe desactivar auto_sync sin borrar la conexión
    const downgrade = await request(app)
      .put('/users/me/plan')
      .set('Authorization', `Bearer ${token}`)
      .send({ plan: 'free' });
    expect(downgrade.status).toBe(200);

    const connRow = await pool.query<{ auto_sync: boolean }>(
      `SELECT auto_sync FROM calendar_connections WHERE user_id = $1 AND provider = 'google'`,
      [userId]
    );
    expect(connRow.rowCount).toBe(1);
    expect(connRow.rows[0].auto_sync).toBe(false);
  });

  it('bloquea PUT /users/me/plan con 404 cuando ENABLE_PLAN_TOGGLE es false', async () => {
    const reg = await request(app).post('/auth/register').send({
      nombre: 'Sin Demo',
      email: 'sindemo@ejemplo.cl',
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

      const profile = await request(app)
        .get('/users/me/profile')
        .set('Authorization', `Bearer ${reg.body.token}`);
      expect(profile.body.capacidades.cambioPlanDemo).toBe(false);
    } finally {
      process.env.ENABLE_PLAN_TOGGLE = prev;
    }
  });

  it('limita recordatorios por evento a 1 en free y sin límite en premium', async () => {
    const reg = await request(app).post('/auth/register').send({
      nombre: 'Rem',
      email: 'rem@ejemplo.cl',
      password: 'Password123!',
    });
    const token = reg.body.token as string;
    const start = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
    const end = new Date(Date.now() + 50 * 3600 * 1000).toISOString();

    const ev = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${token}`)
      .send({ titulo: 'Con recordatorios', startsAt: start, endsAt: end });
    const eventId = ev.body.event.id;

    // Free con 2 antelaciones -> 403 PREMIUM_REQUERIDO
    const blocked = await request(app)
      .put(`/events/${eventId}/reminders`)
      .set('Authorization', `Bearer ${token}`)
      .send({ minutos: [1440, 60] });
    expect(blocked.status).toBe(403);
    expect(blocked.body.codigo).toBe('PREMIUM_REQUERIDO');

    // Free con 1 antelación -> 200
    const freeOk = await request(app)
      .put(`/events/${eventId}/reminders`)
      .set('Authorization', `Bearer ${token}`)
      .send({ minutos: [30] });
    expect(freeOk.status).toBe(200);

    // Premium con 3 antelaciones -> 200
    await request(app)
      .put('/users/me/plan')
      .set('Authorization', `Bearer ${token}`)
      .send({ plan: 'premium' });

    const premOk = await request(app)
      .put(`/events/${eventId}/reminders`)
      .set('Authorization', `Bearer ${token}`)
      .send({ minutos: [10080, 1440, 120, 60, 15, 5] });
    expect(premOk.status).toBe(200);
    expect(premOk.body.minutos).toEqual([10080, 1440, 120, 60, 15, 5]);
  });

  it('restringe segundo proveedor de calendario, autoSync y exportación masiva .ics al plan premium', async () => {
    const reg = await request(app).post('/auth/register').send({
      nombre: 'Cal Free',
      email: 'calfree@ejemplo.cl',
      password: 'Password123!',
    });
    const token = reg.body.token as string;

    // 1er proveedor permitido en free
    const c1 = await request(app)
      .post('/calendars/google/connect')
      .set('Authorization', `Bearer ${token}`);
    expect(c1.status).toBe(200);

    // 2do proveedor bloqueado en free -> 403 PREMIUM_REQUERIDO
    const c2 = await request(app)
      .post('/calendars/outlook/connect')
      .set('Authorization', `Bearer ${token}`);
    expect(c2.status).toBe(403);
    expect(c2.body.codigo).toBe('PREMIUM_REQUERIDO');

    // autoSync bloqueado en free -> 403 PREMIUM_REQUERIDO
    const autoFree = await request(app)
      .patch('/calendars/google')
      .set('Authorization', `Bearer ${token}`)
      .send({ autoSync: true });
    expect(autoFree.status).toBe(403);
    expect(autoFree.body.codigo).toBe('PREMIUM_REQUERIDO');

    // Exportación masiva .ics bloqueada en free -> 403 PREMIUM_REQUERIDO
    const bulkFree = await request(app)
      .get('/calendars/export.ics')
      .set('Authorization', `Bearer ${token}`);
    expect(bulkFree.status).toBe(403);
    expect(bulkFree.body.codigo).toBe('PREMIUM_REQUERIDO');

    // En premium todas funcionan
    await request(app)
      .put('/users/me/plan')
      .set('Authorization', `Bearer ${token}`)
      .send({ plan: 'premium' });

    expect(
      (
        await request(app)
          .post('/calendars/outlook/connect')
          .set('Authorization', `Bearer ${token}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch('/calendars/google')
          .set('Authorization', `Bearer ${token}`)
          .send({ autoSync: true })
      ).status
    ).toBe(200);
    const bulkPrem = await request(app)
      .get('/calendars/export.ics')
      .set('Authorization', `Bearer ${token}`);
    expect(bulkPrem.status).toBe(200);
    expect(bulkPrem.headers['content-type']).toContain('text/calendar');
  });
});
