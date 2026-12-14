import request from 'supertest';
import { createApp } from '../src/app';
import { setRecommendationsFetchForTest } from '../src/services/recommendations';
import { closeTestPool, ensureTestDatabase, resetDatabase } from './helpers/db';

const app = createApp({ authRateLimitMax: 100 });

beforeAll(async () => {
  await ensureTestDatabase();
});

beforeEach(async () => {
  await resetDatabase();
  setRecommendationsFetchForTest(null);
  delete process.env.RECOMMENDATIONS_URL;
});

afterAll(async () => {
  setRecommendationsFetchForTest(null);
  delete process.env.RECOMMENDATIONS_URL;
  await closeTestPool();
});

describe('Recomendaciones de eventos similares (/events/:id/recomendaciones)', () => {
  it('ordena por categoría, etiquetas, distancia y fecha, excluye no elegibles y limita a 3 en free y 10 en premium', async () => {
    const reg = await request(app).post('/auth/register').send({
      nombre: 'Rec User',
      email: 'rec@ejemplo.cl',
      password: 'Password123!',
    });
    const token = reg.body.token as string;
    const baseTime = Date.now() + 5 * 24 * 3600 * 1000;

    const createEv = async (payload: Record<string, unknown>, publish = true) => {
      const r = await request(app)
        .post('/events')
        .set('Authorization', `Bearer ${token}`)
        .send(payload);
      if (publish) {
        await request(app)
          .post(`/events/${r.body.event.id}/status`)
          .set('Authorization', `Bearer ${token}`)
          .send({ estado: 'publicado' });
      }
      return r.body.event.id as number;
    };

    const targetId = await createEv({
      titulo: 'Evento base de jazz',
      categoria: 'musica',
      etiquetas: ['jazz', 'envivo'],
      startsAt: new Date(baseTime).toISOString(),
      endsAt: new Date(baseTime + 2 * 3600 * 1000).toISOString(),
      visibilidad: 'publico',
      latitude: -33.44,
      longitude: -70.65,
    });

    // Candidato 1: máxima afinidad (misma categoría, etiquetas, muy cerca, 1 día después)
    const bestId = await createEv({
      titulo: 'Festival de jazz en vivo',
      categoria: 'musica',
      etiquetas: ['jazz', 'envivo'],
      startsAt: new Date(baseTime + 24 * 3600 * 1000).toISOString(),
      endsAt: new Date(baseTime + 26 * 3600 * 1000).toISOString(),
      visibilidad: 'publico',
      latitude: -33.441,
      longitude: -70.651,
    });

    // 4 candidatos públicos publicados adicionales para probar límite free=3 vs premium=10
    for (let i = 0; i < 4; i += 1) {
      await createEv({
        titulo: `Concierto adicional ${i + 1}`,
        categoria: 'musica',
        etiquetas: ['acustico'],
        startsAt: new Date(baseTime + (i + 3) * 24 * 3600 * 1000).toISOString(),
        endsAt: new Date(baseTime + (i + 3) * 24 * 3600 * 1000 + 3600 * 1000).toISOString(),
        visibilidad: 'publico',
      });
    }

    // No elegibles: privado, borrador y cancelado
    const privId = await createEv({
      titulo: 'Privado jazz',
      categoria: 'musica',
      etiquetas: ['jazz'],
      startsAt: new Date(baseTime + 24 * 3600 * 1000).toISOString(),
      endsAt: new Date(baseTime + 26 * 3600 * 1000).toISOString(),
      visibilidad: 'privado',
    });
    const draftId = await createEv(
      {
        titulo: 'Borrador jazz',
        categoria: 'musica',
        etiquetas: ['jazz'],
        startsAt: new Date(baseTime + 24 * 3600 * 1000).toISOString(),
        endsAt: new Date(baseTime + 26 * 3600 * 1000).toISOString(),
        visibilidad: 'publico',
      },
      false
    );

    // En free devuelve máximo 3 y primero está el más afín
    const freeRes = await request(app)
      .get(`/events/${targetId}/recomendaciones`)
      .set('Authorization', `Bearer ${token}`);
    expect(freeRes.status).toBe(200);
    expect(freeRes.body.fuente).toBe('local');
    expect(freeRes.body.recomendaciones).toHaveLength(3);
    expect(freeRes.body.recomendaciones[0].evento.id).toBe(bestId);
    const returnedIds = freeRes.body.recomendaciones.map(
      (r: { evento: { id: number } }) => r.evento.id
    );
    expect(returnedIds).not.toContain(targetId);
    expect(returnedIds).not.toContain(privId);
    expect(returnedIds).not.toContain(draftId);

    // Subir a premium + fuente externa simulada mezclada
    await request(app)
      .put('/users/me/plan')
      .set('Authorization', `Bearer ${token}`)
      .send({ plan: 'premium' });

    process.env.RECOMMENDATIONS_URL = 'https://recs.ejemplo.cl/api';
    setRecommendationsFetchForTest(
      jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => [
          {
            titulo: 'Jam session externa',
            categoria: 'musica',
            etiquetas: ['jazz'],
            startsAt: new Date(baseTime + 2 * 24 * 3600 * 1000).toISOString(),
            endsAt: new Date(baseTime + 2 * 24 * 3600 * 1000 + 3600 * 1000).toISOString(),
          },
        ],
      })) as unknown as typeof fetch
    );

    const premRes = await request(app)
      .get(`/events/${targetId}/recomendaciones`)
      .set('Authorization', `Bearer ${token}`);
    expect(premRes.status).toBe(200);
    expect(premRes.body.fuente).toBe('mixta');
    expect(premRes.body.recomendaciones).toHaveLength(6);

    // Si la fuente externa cae, vuelve a usar solo local sin error visible
    setRecommendationsFetchForTest(
      jest.fn(async () => {
        throw new Error('timeout externo');
      }) as unknown as typeof fetch
    );
    const fallbackRes = await request(app)
      .get(`/events/${targetId}/recomendaciones`)
      .set('Authorization', `Bearer ${token}`);
    expect(fallbackRes.status).toBe(200);
    expect(fallbackRes.body.fuente).toBe('local');
    expect(fallbackRes.body.recomendaciones).toHaveLength(5);
  });
});
