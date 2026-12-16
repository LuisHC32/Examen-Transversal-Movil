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

describe('Página pública para compartir (/public/eventos/:id)', () => {
  it('expone HTML con Open Graph y escapa XSS solo para eventos públicos publicados o en curso', async () => {
    const reg = await request(app).post('/auth/register').send({
      nombre: 'Publicador',
      email: 'pub@ejemplo.cl',
      password: 'Password123!',
    });
    const token = reg.body.token as string;
    const start = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const end = new Date(Date.now() + 26 * 3600 * 1000).toISOString();

    const ev = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${token}`)
      .send({
        titulo: 'Feria <script>alert("xss")</script> Cultural',
        descripcion: 'Entrada libre & gratuita',
        lugar: 'Parque "Central"',
        visibilidad: 'publico',
        startsAt: start,
        endsAt: end,
      });
    const id = ev.body.event.id;

    // En borrador devuelve 404
    const draftRes = await request(app).get(`/public/eventos/${id}`);
    expect(draftRes.status).toBe(404);

    // Publicar -> ahora devuelve 200 HTML escapado
    await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ estado: 'publicado' });

    const pubRes = await request(app).get(`/public/eventos/${id}`);
    expect(pubRes.status).toBe(200);
    expect(pubRes.headers['content-type']).toContain('text/html');
    expect(pubRes.text).toContain('property="og:title"');
    expect(pubRes.text).not.toContain('<script>');
    expect(pubRes.text).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');

    // Suspendido público sigue siendo visible con insignia "Suspendido"
    await request(app)
      .post(`/events/${id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ estado: 'suspendido' });

    const suspRes = await request(app).get(`/public/eventos/${id}`);
    expect(suspRes.status).toBe(200);
    expect(suspRes.headers['content-type']).toContain('text/html');
    expect(suspRes.text).toContain('Suspendido');
    expect(suspRes.text).not.toContain('<script>');

    // Privado publicado devuelve 404
    const priv = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${token}`)
      .send({ titulo: 'Privado', visibilidad: 'privado', startsAt: start, endsAt: end });
    await request(app)
      .post(`/events/${priv.body.event.id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ estado: 'publicado' });

    expect((await request(app).get(`/public/eventos/${priv.body.event.id}`)).status).toBe(404);
  });
});
