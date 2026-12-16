import request from 'supertest';
import { createApp } from '../src/app';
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

describe('Perfil y preferencias (/users/me)', () => {
  it('entrega resumen de eventos creados y asistidos y permite actualizar nombre y preferencias válidas', async () => {
    const u1 = await request(app).post('/auth/register').send({
      nombre: 'Luis Inicial',
      email: 'luis@ejemplo.cl',
      password: 'Password123!',
    });
    const u2 = await request(app).post('/auth/register').send({
      nombre: 'Camila',
      email: 'camila@ejemplo.cl',
      password: 'Password123!',
    });

    const start = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const end = new Date(Date.now() + 26 * 3600 * 1000).toISOString();

    await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.body.token}`)
      .send({ titulo: 'Mi evento', startsAt: start, endsAt: end });

    const ev2 = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u2.body.token}`)
      .send({ titulo: 'Evento público', visibilidad: 'publico', startsAt: start, endsAt: end });
    await request(app)
      .post(`/events/${ev2.body.event.id}/status`)
      .set('Authorization', `Bearer ${u2.body.token}`)
      .send({ estado: 'publicado' });
    await request(app)
      .put(`/events/${ev2.body.event.id}/attendance`)
      .set('Authorization', `Bearer ${u1.body.token}`)
      .send({ estado: 'asistire' });

    const profile = await request(app)
      .get('/users/me/profile')
      .set('Authorization', `Bearer ${u1.body.token}`);
    expect(profile.status).toBe(200);
    expect(profile.body.resumen).toEqual({ eventosCreados: 1, eventosAsistidos: 1 });

    const rename = await request(app)
      .patch('/users/me')
      .set('Authorization', `Bearer ${u1.body.token}`)
      .send({ nombre: 'Luis Hernández' });
    expect(rename.status).toBe(200);
    expect(rename.body.user.nombre).toBe('Luis Hernández');

    // Plan free con varias antelaciones -> 403 PREMIUM_REQUERIDO y sin guardar nada
    const prefsBlocked = await request(app)
      .patch('/users/me/preferences')
      .set('Authorization', `Bearer ${u1.body.token}`)
      .send({
        recordatoriosMin: [1440, 60, 15],
        altoContraste: true,
      });
    expect(prefsBlocked.status).toBe(403);
    expect(prefsBlocked.body.codigo).toBe('PREMIUM_REQUERIDO');

    const prefsAfterBlocked = await request(app)
      .get('/users/me/preferences')
      .set('Authorization', `Bearer ${u1.body.token}`);
    expect(prefsAfterBlocked.body.preferencias).toMatchObject({
      recordatoriosMin: [60],
      altoContraste: false,
    });

    // Plan free con 1 antelación -> 200
    const prefsOk = await request(app)
      .patch('/users/me/preferences')
      .set('Authorization', `Bearer ${u1.body.token}`)
      .send({
        recordatoriosMin: [15],
        silencioDesde: '22:00',
        silencioHasta: '07:30',
        altoContraste: true,
        escalaTexto: 'muy_grande',
      });
    expect(prefsOk.status).toBe(200);
    expect(prefsOk.body.preferencias).toMatchObject({
      recordatoriosMin: [15],
      silencioDesde: '22:00',
      silencioHasta: '07:30',
      altoContraste: true,
      escalaTexto: 'muy_grande',
    });
  });

  it('rechaza preferencias inválidas (horas, antelaciones fuera de rango, escala de texto)', async () => {
    const reg = await request(app).post('/auth/register').send({
      nombre: 'Tester',
      email: 't@ejemplo.cl',
      password: 'Password123!',
    });
    const token = reg.body.token as string;

    const badHour = await request(app)
      .patch('/users/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ silencioDesde: '25:99', silencioHasta: '07:00' });
    expect(badHour.status).toBe(400);

    const badReminderLow = await request(app)
      .patch('/users/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ recordatoriosMin: [2] });
    expect(badReminderLow.status).toBe(400);

    const badReminderHigh = await request(app)
      .patch('/users/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ recordatoriosMin: [20000] });
    expect(badReminderHigh.status).toBe(400);

    const badScale = await request(app)
      .patch('/users/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ escalaTexto: 'gigante' });
    expect(badScale.status).toBe(400);
  });
});
