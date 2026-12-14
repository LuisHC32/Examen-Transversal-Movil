import request from 'supertest';
import { createApp } from '../src/app';
import { setNominatimDepsForTest } from '../src/services/geo/nominatim';
import { closeTestPool, ensureTestDatabase, resetDatabase } from './helpers/db';

beforeAll(async () => {
  await ensureTestDatabase();
});

beforeEach(async () => {
  await resetDatabase();
  setNominatimDepsForTest(null);
});

afterAll(async () => {
  setNominatimDepsForTest(null);
  await closeTestPool();
});

describe('Ubicación y geocodificación (/geo)', () => {
  it('normaliza Nominatim, envía User-Agent, usa caché en la segunda llamada y falla limpio si no responde', async () => {
    const app = createApp({ authRateLimitMax: 100, geoRateLimitMax: 60 });
    const reg = await request(app).post('/auth/register').send({
      nombre: 'Geo User',
      email: 'geo@ejemplo.cl',
      password: 'Password123!',
    });
    const token = reg.body.token as string;

    const fakeFetch = jest.fn(async (url: string, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers['User-Agent']).toContain('EventosHernandezLuis');
      if (url.includes('/search')) {
        return {
          ok: true,
          status: 200,
          json: async () => [
            { display_name: 'Plaza de Armas, Santiago, Chile', lat: '-33.4378', lon: '-70.6504' },
          ],
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          display_name: 'Santiago Centro, Chile',
          lat: '-33.4378',
          lon: '-70.6504',
        }),
      };
    });

    setNominatimDepsForTest({
      fetchFn: fakeFetch as unknown as typeof fetch,
      sleep: async () => undefined,
      minIntervalMs: 0,
    });

    // Validación q demasiado corta -> 400
    const shortQ = await request(app)
      .get('/geo/search?q=ab')
      .set('Authorization', `Bearer ${token}`);
    expect(shortQ.status).toBe(400);

    // Primera llamada va a Nominatim
    const r1 = await request(app)
      .get('/geo/search?q=Plaza+de+Armas')
      .set('Authorization', `Bearer ${token}`);
    expect(r1.status).toBe(200);
    expect(r1.body.fuente).toBe('nominatim');
    expect(r1.body.resultados).toEqual([
      { nombre: 'Plaza de Armas, Santiago, Chile', latitude: -33.4378, longitude: -70.6504 },
    ]);

    // Segunda llamada usa caché
    const r2 = await request(app)
      .get('/geo/search?q=plaza%20de%20armas')
      .set('Authorization', `Bearer ${token}`);
    expect(r2.status).toBe(200);
    expect(r2.body.fuente).toBe('cache');
    expect(fakeFetch).toHaveBeenCalledTimes(1);

    // Reverse válido e inválido
    const badRev = await request(app)
      .get('/geo/reverse?lat=999&lon=0')
      .set('Authorization', `Bearer ${token}`);
    expect(badRev.status).toBe(400);

    const okRev = await request(app)
      .get('/geo/reverse?lat=-33.4378&lon=-70.6504')
      .set('Authorization', `Bearer ${token}`);
    expect(okRev.status).toBe(200);
    expect(okRev.body.resultados[0].nombre).toContain('Santiago');

    // Si Nominatim falla sin caché responde 200 con fuente 'no_disponible'
    setNominatimDepsForTest({
      fetchFn: jest.fn(async () => {
        throw new Error('network error');
      }) as unknown as typeof fetch,
      sleep: async () => undefined,
      minIntervalMs: 0,
    });

    const fallback = await request(app)
      .get('/geo/search?q=Lugar+Inalcanzable')
      .set('Authorization', `Bearer ${token}`);
    expect(fallback.status).toBe(200);
    expect(fallback.body).toEqual({ resultados: [], fuente: 'no_disponible' });
  });

  it('aplica límite de peticiones por minuto en /geo', async () => {
    const app = createApp({ authRateLimitMax: 100, geoRateLimitMax: 2 });
    const reg = await request(app).post('/auth/register').send({
      nombre: 'Limit',
      email: 'lim@ejemplo.cl',
      password: 'Password123!',
    });
    const token = reg.body.token as string;

    setNominatimDepsForTest({
      fetchFn: jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => [],
      })) as unknown as typeof fetch,
      sleep: async () => undefined,
      minIntervalMs: 0,
    });

    expect(
      (await request(app).get('/geo/search?q=uno+dos').set('Authorization', `Bearer ${token}`))
        .status
    ).toBe(200);
    expect(
      (await request(app).get('/geo/search?q=dos+tres').set('Authorization', `Bearer ${token}`))
        .status
    ).toBe(200);
    expect(
      (await request(app).get('/geo/search?q=tres+cuatro').set('Authorization', `Bearer ${token}`))
        .status
    ).toBe(429);
  });
});
