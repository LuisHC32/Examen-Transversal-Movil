import request from 'supertest';
import { createApp } from '../src/app';
import { ALL_EVENT_STATUSES, canTransition } from '../src/services/eventStatus';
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
      publicado: ['borrador', 'en_curso', 'cancelado', 'finalizado'],
      en_curso: ['cancelado', 'finalizado'],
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
});
