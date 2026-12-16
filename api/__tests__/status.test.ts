import request from 'supertest';
import { createApp } from '../src/app';
import {
  ALL_EVENT_STATUSES,
  canTransition,
  EN_CURSO_ANTICIPACION_MIN,
} from '../src/services/eventStatus';
import { closeTestPool, ensureTestDatabase, resetDatabase } from './helpers/db';

const app = createApp({ authRateLimitMax: 100 });

async function registerUser(email: string) {
  const res = await request(app).post('/auth/register').send({
    nombre: 'Tester',
    email,
    password: 'Password123!',
  });
  return res.body.token as string;
}

function futureDates() {
  const start = new Date(Date.now() + 24 * 3600 * 1000);
  const end = new Date(start.getTime() + 2 * 3600 * 1000);
  return { startsAt: start.toISOString(), endsAt: end.toISOString() };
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

describe('Estados del evento y matriz de transiciones', () => {
  it('verifica la matriz completa de canTransition(desde, hacia)', () => {
    const expected: Record<string, string[]> = {
      borrador: ['publicado', 'cancelado'],
      publicado: ['borrador', 'en_curso', 'suspendido', 'cancelado', 'finalizado'],
      en_curso: ['suspendido', 'cancelado', 'finalizado'],
      suspendido: ['publicado', 'en_curso', 'cancelado'],
      cancelado: [],
      finalizado: [],
    };

    for (const from of ALL_EVENT_STATUSES) {
      for (const to of ALL_EVENT_STATUSES) {
        expect(canTransition(from, to)).toBe(expected[from].includes(to));
      }
    }
  });

  it('rechaza editar estado por PUT o PATCH con 400', async () => {
    const token = await registerUser('uno@ejemplo.cl');
    const { startsAt, endsAt } = futureDates();
    const created = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${token}`)
      .send({ titulo: 'Evento', startsAt, endsAt });
    const id = created.body.event.id;

    const putRes = await request(app)
      .put(`/events/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ titulo: 'Evento', startsAt, endsAt, estado: 'publicado' });
    expect(putRes.status).toBe(400);

    const patchRes = await request(app)
      .patch(`/events/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ estado: 'publicado' });
    expect(patchRes.status).toBe(400);
  });

  it('permite transiciones válidas, impide editar estados finales y bloquea volver a borrador con asistentes confirmados', async () => {
    const ownerToken = await registerUser('dueno@ejemplo.cl');
    const guestToken = await registerUser('invitado@ejemplo.cl');
    const { startsAt, endsAt } = futureDates();

    const created = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ titulo: 'Conferencia', visibilidad: 'publico', startsAt, endsAt });
    const id = created.body.event.id;

    // borrador -> finalizado inválida
    const bad1 = await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'finalizado' });
    expect(bad1.status).toBe(409);
    expect(bad1.body.codigo).toBe('TRANSICION_INVALIDA');

    // borrador -> publicado válida
    const pub = await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'publicado' });
    expect(pub.status).toBe(200);
    expect(pub.body.event.estado).toBe('publicado');

    // publicado -> borrador sin asistentes es válida
    const backToDraft = await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'borrador' });
    expect(backToDraft.status).toBe(200);

    // Re-publicar y confirmar asistencia
    await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'publicado' });
    await request(app)
      .put(`/events/${id}/attendance`)
      .set('Authorization', `Bearer ${guestToken}`)
      .send({ estado: 'asistire' });

    // Con asistentes confirmados no se puede volver a borrador
    const blockedDraft = await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'borrador' });
    expect(blockedDraft.status).toBe(409);

    // Mover el inicio al pasado para cumplir la regla de tiempo de en_curso y finalizado
    const startedStart = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const startedEnd = new Date(Date.now() + 90 * 60 * 1000).toISOString();
    await request(app)
      .patch(`/events/${id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ startsAt: startedStart, endsAt: startedEnd });

    // publicado -> en_curso -> finalizado
    const live = await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'en_curso' });
    expect(live.status).toBe(200);

    const finished = await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'finalizado' });
    expect(finished.status).toBe(200);

    // Estado final no se puede editar ni transicionar
    const editFinal = await request(app)
      .patch(`/events/${id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ titulo: 'No debería dejar' });
    expect(editFinal.status).toBe(409);

    const transFinal = await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'cancelado' });
    expect(transFinal.status).toBe(409);

    // El asistente confirmado recibió notificaciones por los cambios de estado (en_curso y finalizado), no el actor
    const guestNotifs = await request(app)
      .get('/notifications')
      .set('Authorization', `Bearer ${guestToken}`);
    expect(guestNotifs.status).toBe(200);
    expect(
      guestNotifs.body.items.filter((n: { tipo: string }) => n.tipo === 'cambio_estado').length
    ).toBeGreaterThanOrEqual(2);

    const ownerNotifs = await request(app)
      .get('/notifications')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerNotifs.body.items).toHaveLength(0);
  });

  it('aplica la regla de tiempo para en_curso (60 min antes) y finalizado (solo iniciado)', async () => {
    const ownerToken = await registerUser('tiempo@ejemplo.cl');
    const farStart = new Date(Date.now() + (EN_CURSO_ANTICIPACION_MIN + 60) * 60 * 1000);
    const farEnd = new Date(farStart.getTime() + 2 * 3600 * 1000);

    const created = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        titulo: 'Evento futuro',
        startsAt: farStart.toISOString(),
        endsAt: farEnd.toISOString(),
      });
    const id = created.body.event.id as number;

    await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'publicado' });

    // Falta más de 60 min -> en_curso bloqueado con 409 TRANSICION_INVALIDA
    const earlyLive = await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'en_curso' });
    expect(earlyLive.status).toBe(409);
    expect(earlyLive.body.codigo).toBe('TRANSICION_INVALIDA');
    expect(earlyLive.body.error).toContain(`${EN_CURSO_ANTICIPACION_MIN} minutos`);

    // Aún no empieza -> finalizado bloqueado con 409 TRANSICION_INVALIDA
    const earlyFinish = await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'finalizado' });
    expect(earlyFinish.status).toBe(409);
    expect(earlyFinish.body.codigo).toBe('TRANSICION_INVALIDA');
    expect(earlyFinish.body.error).toMatch(/ya comenzó/i);

    // Dentro de los 60 min previos (ej. 30 min antes) -> en_curso permitido, pero finalizado sigue bloqueado
    const soonStart = new Date(Date.now() + 30 * 60 * 1000);
    const soonEnd = new Date(soonStart.getTime() + 2 * 3600 * 1000);
    await request(app)
      .patch(`/events/${id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ startsAt: soonStart.toISOString(), endsAt: soonEnd.toISOString() });

    const okLive = await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'en_curso' });
    expect(okLive.status).toBe(200);
    expect(okLive.body.event.estado).toBe('en_curso');

    const stillEarlyFinish = await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'finalizado' });
    expect(stillEarlyFinish.status).toBe(409);
    expect(stillEarlyFinish.body.codigo).toBe('TRANSICION_INVALIDA');

    // Una vez iniciado -> finalizado permitido
    const pastStart = new Date(Date.now() - 5 * 60 * 1000);
    const futureEnd = new Date(Date.now() + 60 * 60 * 1000);
    await request(app)
      .patch(`/events/${id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ startsAt: pastStart.toISOString(), endsAt: futureEnd.toISOString() });

    const okFinish = await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'finalizado' });
    expect(okFinish.status).toBe(200);
    expect(okFinish.body.event.estado).toBe('finalizado');
  });

  it('soporta ciclo completo del estado suspendido: editable, reanudable, bloquea borrador/finalizado y notifica asistentes', async () => {
    const ownerToken = await registerUser('org-susp@ejemplo.cl');
    const guestToken = await registerUser('att-susp@ejemplo.cl');
    const soonStart = new Date(Date.now() + 30 * 60 * 1000);
    const soonEnd = new Date(soonStart.getTime() + 2 * 3600 * 1000);

    const created = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        titulo: 'Feria barrial',
        visibilidad: 'publico',
        startsAt: soonStart.toISOString(),
        endsAt: soonEnd.toISOString(),
      });
    const id = created.body.event.id as number;

    await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'publicado' });

    await request(app)
      .put(`/events/${id}/attendance`)
      .set('Authorization', `Bearer ${guestToken}`)
      .send({ estado: 'asistire' });

    // publicado -> suspendido
    const susp1 = await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'suspendido' });
    expect(susp1.status).toBe(200);
    expect(susp1.body.event.estado).toBe('suspendido');

    // Suspendido NO es final: se puede editar
    const editSusp = await request(app)
      .patch(`/events/${id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ titulo: 'Feria barrial (nueva fecha)' });
    expect(editSusp.status).toBe(200);
    expect(editSusp.body.event.titulo).toBe('Feria barrial (nueva fecha)');

    // No se permite suspendido -> borrador ni suspendido -> finalizado
    const toDraft = await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'borrador' });
    expect(toDraft.status).toBe(409);
    expect(toDraft.body.codigo).toBe('TRANSICION_INVALIDA');

    const toFinal = await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ estado: 'finalizado' });
    expect(toFinal.status).toBe(409);
    expect(toFinal.body.codigo).toBe('TRANSICION_INVALIDA');

    // El asistente recibió notificación cambio_estado con "Suspendido"
    const guestNotifs = await request(app)
      .get('/notifications')
      .set('Authorization', `Bearer ${guestToken}`);
    expect(guestNotifs.status).toBe(200);
    expect(
      guestNotifs.body.items.some(
        (n: { tipo: string; cuerpo: string }) =>
          n.tipo === 'cambio_estado' && n.cuerpo.includes('Suspendido')
      )
    ).toBe(true);

    // Reanudar: suspendido -> publicado -> en_curso -> suspendido -> en_curso -> suspendido -> cancelado
    expect(
      (
        await request(app)
          .post(`/events/${id}/status`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ estado: 'publicado' })
      ).status
    ).toBe(200);

    expect(
      (
        await request(app)
          .post(`/events/${id}/status`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ estado: 'en_curso' })
      ).status
    ).toBe(200);

    expect(
      (
        await request(app)
          .post(`/events/${id}/status`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ estado: 'suspendido' })
      ).status
    ).toBe(200);

    expect(
      (
        await request(app)
          .post(`/events/${id}/status`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ estado: 'en_curso' })
      ).status
    ).toBe(200);

    expect(
      (
        await request(app)
          .post(`/events/${id}/status`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ estado: 'suspendido' })
      ).status
    ).toBe(200);

    expect(
      (
        await request(app)
          .post(`/events/${id}/status`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ estado: 'cancelado' })
      ).status
    ).toBe(200);
  });
});
