import request from 'supertest';
import { createApp } from '../src/app';
import { closeTestPool, ensureTestDatabase, resetDatabase } from './helpers/db';

const app = createApp({ authRateLimitMax: 100 });

async function registerAndToken(nombre: string, email: string) {
  const res = await request(app).post('/auth/register').send({
    nombre,
    email,
    password: 'Password123!',
  });
  return { token: res.body.token as string, user: res.body.user as { id: number } };
}

function futureDates(offsetHours = 24, durationHours = 2) {
  const start = new Date(Date.now() + offsetHours * 3600 * 1000);
  const end = new Date(start.getTime() + durationHours * 3600 * 1000);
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

describe('Gestión de eventos (/events)', () => {
  it('crea un evento en estado borrador asignado al dueño del token e ignora campos prohibidos', async () => {
    const u1 = await registerAndToken('Luis', 'luis@ejemplo.cl');
    const u2 = await registerAndToken('Otra', 'otra@ejemplo.cl');
    const { startsAt, endsAt } = futureDates();

    const res = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        titulo: 'Taller de música',
        descripcion: 'Sesión práctica de guitarra',
        categoria: 'musica',
        etiquetas: ['guitarra', 'taller'],
        startsAt,
        endsAt,
        lugar: 'Sala 3',
        latitude: -33.45,
        longitude: -70.66,
        visibilidad: 'publico',
        cupo: 15,
        ownerId: u2.user.id,
        owner_id: u2.user.id,
        estado: 'publicado',
        provider: 'google',
        externalId: 'ext-123',
      });

    expect(res.status).toBe(201);
    expect(res.body.event).toMatchObject({
      ownerId: u1.user.id,
      estado: 'borrador',
      titulo: 'Taller de música',
      categoria: 'musica',
      etiquetas: ['guitarra', 'taller'],
      visibilidad: 'publico',
      cupo: 15,
      provider: null,
      externalId: null,
      version: 1,
    });
  });

  it('trata clientId como idempotente para no duplicar en reintentos', async () => {
    const u1 = await registerAndToken('Luis', 'luis@ejemplo.cl');
    const { startsAt, endsAt } = futureDates();
    const clientId = '22222222-2222-4222-8222-222222222222';

    const first = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ titulo: 'Reunión', startsAt, endsAt, clientId });

    const second = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ titulo: 'Reunión', startsAt, endsAt, clientId });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.event.id).toBe(first.body.event.id);
  });

  it('valida campos inválidos con 400', async () => {
    const u1 = await registerAndToken('Luis', 'luis@ejemplo.cl');
    const { startsAt, endsAt } = futureDates();

    // Título vacío
    const r1 = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ titulo: '   ', startsAt, endsAt });
    expect(r1.status).toBe(400);

    // Fecha fin anterior a inicio
    const r2 = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ titulo: 'Evento', startsAt: endsAt, endsAt: startsAt });
    expect(r2.status).toBe(400);

    // Duración mayor a 30 días
    const r3 = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        titulo: 'Evento largo',
        startsAt,
        endsAt: new Date(new Date(startsAt).getTime() + 35 * 24 * 3600 * 1000).toISOString(),
      });
    expect(r3.status).toBe(400);

    // Coordenada sin pareja
    const r4 = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ titulo: 'Sin lon', startsAt, endsAt, latitude: -33.45 });
    expect(r4.status).toBe(400);

    // Zona horaria inválida
    const r5 = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ titulo: 'Zona mala', startsAt, endsAt, zonaHoraria: 'Planeta/Marte' });
    expect(r5.status).toBe(400);

    // Más de 8 etiquetas
    const r6 = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        titulo: 'Muchas etiquetas',
        startsAt,
        endsAt,
        etiquetas: ['1', '2', '3', '4', '5', '6', '7', '8', '9'],
      });
    expect(r6.status).toBe(400);
  });

  it('lista y filtra por ámbito, estado, categoría, etiqueta, texto q, fechas y paginación', async () => {
    const u1 = await registerAndToken('Luis', 'luis@ejemplo.cl');
    const u2 = await registerAndToken('Camila', 'camila@ejemplo.cl');
    const d1 = futureDates(24, 2);
    const d2 = futureDates(72, 2);

    const e1 = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        titulo: 'Concierto de jazz',
        descripcion: 'Noche de improvisación en vivo',
        categoria: 'musica',
        etiquetas: ['jazz', 'noche'],
        visibilidad: 'publico',
        ...d1,
      });

    await request(app)
      .post(`/events/${e1.body.event.id}/status`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ estado: 'publicado' });

    await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        titulo: 'Torneo de ajedrez',
        descripcion: 'Rondas rápidas',
        categoria: 'deporte',
        etiquetas: ['ajedrez'],
        visibilidad: 'privado',
        ...d2,
      });

    const byCat = await request(app)
      .get('/events?ambito=mios&categoria=musica&etiqueta=jazz&q=improvisaci')
      .set('Authorization', `Bearer ${u1.token}`);
    expect(byCat.status).toBe(200);
    expect(byCat.body.total).toBe(1);
    expect(byCat.body.items[0].titulo).toBe('Concierto de jazz');

    const byDates = await request(app)
      .get(`/events?ambito=mios&desde=${encodeURIComponent(d2.startsAt)}&page=1&limit=1`)
      .set('Authorization', `Bearer ${u1.token}`);
    expect(byDates.status).toBe(200);
    expect(byDates.body.total).toBe(1);
    expect(byDates.body.items[0].titulo).toBe('Torneo de ajedrez');

    // Explorar muestra eventos públicos publicados (tanto ajenos como propios)
    const exploreOther = await request(app)
      .get('/events?ambito=explorar')
      .set('Authorization', `Bearer ${u2.token}`);
    expect(exploreOther.status).toBe(200);
    expect(exploreOther.body.items).toHaveLength(1);
    expect(exploreOther.body.items[0].titulo).toBe('Concierto de jazz');

    const exploreOwner = await request(app)
      .get('/events?ambito=explorar')
      .set('Authorization', `Bearer ${u1.token}`);
    expect(exploreOwner.status).toBe(200);
    expect(exploreOwner.body.items).toHaveLength(1);
    expect(exploreOwner.body.items[0].titulo).toBe('Concierto de jazz');
  });

  it('edita con PUT y PATCH, controla conflictos de baseVersion (409) y borra lógicamente apareciendo en /events/changes', async () => {
    const u1 = await registerAndToken('Luis', 'luis@ejemplo.cl');
    const { startsAt, endsAt } = futureDates();

    const created = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ titulo: 'Original', startsAt, endsAt });
    const id = created.body.event.id;

    const patched = await request(app)
      .patch(`/events/${id}`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ titulo: 'Editado con PATCH', baseVersion: 1 });
    expect(patched.status).toBe(200);
    expect(patched.body.event.version).toBe(2);

    const conflict = await request(app)
      .patch(`/events/${id}`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ titulo: 'Desactualizado', baseVersion: 1 });
    expect(conflict.status).toBe(409);
    expect(conflict.body.codigo).toBe('CONFLICTO_VERSION');
    expect(conflict.body.actual.titulo).toBe('Editado con PATCH');
    expect(conflict.body.actual.version).toBe(2);

    const putOk = await request(app)
      .put(`/events/${id}`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        titulo: 'Editado con PUT',
        descripcion: 'Actualizado',
        categoria: 'cultura',
        etiquetas: ['arte'],
        startsAt,
        endsAt,
        visibilidad: 'privado',
        baseVersion: 2,
      });
    expect(putOk.status).toBe(200);
    expect(putOk.body.event.version).toBe(3);

    const beforeDelete = new Date(Date.now() - 1000).toISOString();
    const del = await request(app)
      .delete(`/events/${id}`)
      .set('Authorization', `Bearer ${u1.token}`);
    expect(del.status).toBe(204);

    const list = await request(app)
      .get('/events?ambito=mios')
      .set('Authorization', `Bearer ${u1.token}`);
    expect(list.body.items).toHaveLength(0);

    const changes = await request(app)
      .get(`/events/changes?since=${encodeURIComponent(beforeDelete)}`)
      .set('Authorization', `Bearer ${u1.token}`);
    expect(changes.status).toBe(200);
    expect(changes.body.eliminados.map((e: { id: number }) => e.id)).toContain(id);
  });

  it('aísla eventos privados ajenos devolviendo 404 en GET, PUT, PATCH y DELETE', async () => {
    const u1 = await registerAndToken('Dueño', 'dueno@ejemplo.cl');
    const u2 = await registerAndToken('Intruso', 'intruso@ejemplo.cl');
    const { startsAt, endsAt } = futureDates();

    const ev = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ titulo: 'Secreto', visibilidad: 'privado', startsAt, endsAt });
    const id = ev.body.event.id;

    expect(
      (await request(app).get(`/events/${id}`).set('Authorization', `Bearer ${u2.token}`)).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/events/${id}`)
          .set('Authorization', `Bearer ${u2.token}`)
          .send({ titulo: 'Hack' })
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .put(`/events/${id}`)
          .set('Authorization', `Bearer ${u2.token}`)
          .send({ titulo: 'Hack', startsAt, endsAt })
      ).status
    ).toBe(404);
    expect(
      (await request(app).delete(`/events/${id}`).set('Authorization', `Bearer ${u2.token}`))
        .status
    ).toBe(404);
  });

  it('incluye un evento público suspendido en /events/changes para un asistente registrado', async () => {
    const owner = await registerAndToken('Organizador', 'org-changes@ejemplo.cl');
    const attendee = await registerAndToken('Asistente', 'att-changes@ejemplo.cl');
    const { startsAt, endsAt } = futureDates();

    const created = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        titulo: 'Taller reconciliable',
        visibilidad: 'publico',
        startsAt,
        endsAt,
      });
    const eventId = created.body.event.id as number;

    const published = await request(app)
      .post(`/events/${eventId}/status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ estado: 'publicado' });
    expect(published.status).toBe(200);

    const rsvp = await request(app)
      .put(`/events/${eventId}/attendance`)
      .set('Authorization', `Bearer ${attendee.token}`)
      .send({ estado: 'asistire' });
    expect(rsvp.status).toBe(200);

    const beforeSuspend = new Date(Date.now() - 1000).toISOString();

    const suspended = await request(app)
      .post(`/events/${eventId}/status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ estado: 'suspendido' });
    expect(suspended.status).toBe(200);

    const changes = await request(app)
      .get(`/events/changes?since=${encodeURIComponent(beforeSuspend)}`)
      .set('Authorization', `Bearer ${attendee.token}`);
    expect(changes.status).toBe(200);

    const changedEvent = (
      changes.body.eventos as Array<{ id: number; estado: string }>
    ).find((ev) => ev.id === eventId);
    expect(changedEvent).toBeDefined();
    expect(changedEvent?.estado).toBe('suspendido');
  });

  it('incluye un evento público cancelado en /events/changes y en ambito=asistire para un asistente registrado, ocultándolo a terceros', async () => {
    const owner = await registerAndToken('Organizador Cancel', 'org-cancel-ch@ejemplo.cl');
    const attendee = await registerAndToken('Asistente Cancel', 'att-cancel-ch@ejemplo.cl');
    const stranger = await registerAndToken('Ajeno Cancel', 'stranger-cancel@ejemplo.cl');
    const { startsAt, endsAt } = futureDates();

    const created = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        titulo: 'Seminario cancelable',
        visibilidad: 'publico',
        startsAt,
        endsAt,
      });
    const eventId = created.body.event.id as number;

    await request(app)
      .post(`/events/${eventId}/status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ estado: 'publicado' });

    const rsvp = await request(app)
      .put(`/events/${eventId}/attendance`)
      .set('Authorization', `Bearer ${attendee.token}`)
      .send({ estado: 'asistire' });
    expect(rsvp.status).toBe(200);

    const beforeCancel = new Date(Date.now() - 1000).toISOString();

    const cancelled = await request(app)
      .post(`/events/${eventId}/status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ estado: 'cancelado' });
    expect(cancelled.status).toBe(200);

    // El asistente recibe el evento con estado 'cancelado' en GET /events/changes
    const changes = await request(app)
      .get(`/events/changes?since=${encodeURIComponent(beforeCancel)}`)
      .set('Authorization', `Bearer ${attendee.token}`);
    expect(changes.status).toBe(200);
    const changedEvent = (
      changes.body.eventos as Array<{ id: number; estado: string }>
    ).find((ev) => ev.id === eventId);
    expect(changedEvent).toBeDefined();
    expect(changedEvent?.estado).toBe('cancelado');

    // También sigue visible en ambito=asistire y en su detalle para el asistente
    const attendingList = await request(app)
      .get('/events?ambito=asistire')
      .set('Authorization', `Bearer ${attendee.token}`);
    expect(attendingList.status).toBe(200);
    expect(
      (attendingList.body.items as Array<{ id: number; estado: string }>).find(
        (ev) => ev.id === eventId
      )?.estado
    ).toBe('cancelado');

    const attendeeDetail = await request(app)
      .get(`/events/${eventId}`)
      .set('Authorization', `Bearer ${attendee.token}`);
    expect(attendeeDetail.status).toBe(200);
    expect(attendeeDetail.body.event.estado).toBe('cancelado');

    // Un tercero sin asistencia no lo ve en detalle ni en /events/changes
    const strangerDetail = await request(app)
      .get(`/events/${eventId}`)
      .set('Authorization', `Bearer ${stranger.token}`);
    expect(strangerDetail.status).toBe(404);

    const strangerChanges = await request(app)
      .get(`/events/changes?since=${encodeURIComponent(beforeCancel)}`)
      .set('Authorization', `Bearer ${stranger.token}`);
    expect(strangerChanges.status).toBe(200);
    expect(
      (strangerChanges.body.eventos as Array<{ id: number }>).some((ev) => ev.id === eventId)
    ).toBe(false);
  });
});
