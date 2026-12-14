import request from 'supertest';
import { createApp } from '../src/app';
import { closeTestPool, ensureTestDatabase, resetDatabase } from './helpers/db';

const app = createApp({ authRateLimitMax: 100 });

async function registerUser(nombre: string, email: string) {
  const res = await request(app).post('/auth/register').send({
    nombre,
    email,
    password: 'Password123!',
  });
  return { token: res.body.token as string, user: res.body.user as { id: number } };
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

describe('Confirmación de asistencia (RSVP)', () => {
  it('permite RSVP en evento público publicado, controla cupo, permite cambiar/quitar y restringe lista de asistentes al dueño', async () => {
    const owner = await registerUser('Organizador', 'org@ejemplo.cl');
    const guest1 = await registerUser('Invitado Uno', 'g1@ejemplo.cl');
    const guest2 = await registerUser('Invitado Dos', 'g2@ejemplo.cl');
    const { startsAt, endsAt } = futureDates();

    // Evento público en borrador
    const evRes = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ titulo: 'Cupo limitado', visibilidad: 'publico', cupo: 1, startsAt, endsAt });
    const eventId = evRes.body.event.id;

    // En borrador el dueño recibe 409 y un ajeno recibe 404 (no visible)
    const ownerDraftRsvp = await request(app)
      .put(`/events/${eventId}/attendance`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ estado: 'asistire' });
    expect(ownerDraftRsvp.status).toBe(409);

    const guestDraftRsvp = await request(app)
      .put(`/events/${eventId}/attendance`)
      .set('Authorization', `Bearer ${guest1.token}`)
      .send({ estado: 'asistire' });
    expect(guestDraftRsvp.status).toBe(404);

    // Publicar
    await request(app)
      .post(`/events/${eventId}/status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ estado: 'publicado' });

    // Invitado 1 confirma -> ocupa el cupo de 1
    const ok1 = await request(app)
      .put(`/events/${eventId}/attendance`)
      .set('Authorization', `Bearer ${guest1.token}`)
      .send({ estado: 'asistire' });
    expect(ok1.status).toBe(200);
    expect(ok1.body.asistentesConfirmados).toBe(1);

    // Invitado 2 intenta confirmar -> 409 CUPO_LLENO
    const full = await request(app)
      .put(`/events/${eventId}/attendance`)
      .set('Authorization', `Bearer ${guest2.token}`)
      .send({ estado: 'asistire' });
    expect(full.status).toBe(409);
    expect(full.body.codigo).toBe('CUPO_LLENO');

    // Pero "quizas" no cuenta para el cupo y sí se permite
    const maybe = await request(app)
      .put(`/events/${eventId}/attendance`)
      .set('Authorization', `Bearer ${guest2.token}`)
      .send({ estado: 'quizas' });
    expect(maybe.status).toBe(200);
    expect(maybe.body.asistentesConfirmados).toBe(1);

    // Solo el dueño puede ver la lista de asistentes
    const guestAttendees = await request(app)
      .get(`/events/${eventId}/attendees`)
      .set('Authorization', `Bearer ${guest1.token}`);
    expect(guestAttendees.status).toBe(404);

    const ownerAttendees = await request(app)
      .get(`/events/${eventId}/attendees`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(ownerAttendees.status).toBe(200);
    expect(ownerAttendees.body.asistentes).toHaveLength(2);

    // Invitado 1 quita su asistencia -> libera el cupo
    const delRsvp = await request(app)
      .delete(`/events/${eventId}/attendance`)
      .set('Authorization', `Bearer ${guest1.token}`);
    expect(delRsvp.status).toBe(204);

    // Ahora Invitado 2 sí puede pasar a asistire
    const ok2 = await request(app)
      .put(`/events/${eventId}/attendance`)
      .set('Authorization', `Bearer ${guest2.token}`)
      .send({ estado: 'asistire' });
    expect(ok2.status).toBe(200);
    expect(ok2.body.asistentesConfirmados).toBe(1);
  });

  it('rechaza RSVP en evento privado ajeno con 404 y en evento cancelado con 409', async () => {
    const owner = await registerUser('Organizador', 'org@ejemplo.cl');
    const guest = await registerUser('Invitado', 'guest@ejemplo.cl');
    const { startsAt, endsAt } = futureDates();

    const priv = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ titulo: 'Privado', visibilidad: 'privado', startsAt, endsAt });
    await request(app)
      .post(`/events/${priv.body.event.id}/status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ estado: 'publicado' });

    const privAttempt = await request(app)
      .put(`/events/${priv.body.event.id}/attendance`)
      .set('Authorization', `Bearer ${guest.token}`)
      .send({ estado: 'asistire' });
    expect(privAttempt.status).toBe(404);

    // Cancelado no permite nuevos RSVP
    await request(app)
      .post(`/events/${priv.body.event.id}/status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ estado: 'cancelado' });

    const cancelledAttempt = await request(app)
      .put(`/events/${priv.body.event.id}/attendance`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ estado: 'asistire' });
    expect(cancelledAttempt.status).toBe(409);
  });
});
