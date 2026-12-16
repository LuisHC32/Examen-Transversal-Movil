import request from 'supertest';
import { createApp } from '../src/app';
import {
  DEFAULT_NOMINATIM_USER_AGENT,
  setNominatimDepsForTest,
} from '../src/services/geo/nominatim';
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

  it('usa User-Agent por defecto del proyecto, envía NOMINATIM_EMAIL y registra 403 y 429 con console.warn', async () => {
    const app = createApp({ authRateLimitMax: 100, geoRateLimitMax: 60 });
    const reg = await request(app).post('/auth/register').send({
      nombre: 'Geo UA',
      email: 'geoua@ejemplo.cl',
      password: 'Password123!',
    });
    const token = reg.body.token as string;

    const prevUa = process.env.NOMINATIM_USER_AGENT;
    const prevEmail = process.env.NOMINATIM_EMAIL;
    delete process.env.NOMINATIM_USER_AGENT;
    process.env.NOMINATIM_EMAIL = 'luis.hernandez@novatechnology.site';

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      let seenUrl = '';
      let seenUa = '';
      setNominatimDepsForTest({
        fetchFn: jest.fn(async (url: string, init?: RequestInit) => {
          seenUrl = url;
          seenUa = ((init?.headers ?? {}) as Record<string, string>)['User-Agent'];
          return {
            ok: true,
            status: 200,
            json: async () => [
              { display_name: 'Valparaíso, Chile', lat: '-33.0472', lon: '-71.6127' },
            ],
          };
        }) as unknown as typeof fetch,
        sleep: async () => undefined,
        minIntervalMs: 0,
      });

      const okRes = await request(app)
        .get('/geo/search?q=Valparaiso')
        .set('Authorization', `Bearer ${token}`);
      expect(okRes.status).toBe(200);
      expect(seenUa).toBe(DEFAULT_NOMINATIM_USER_AGENT);
      expect(seenUa).toBe(
        'EventosHernandezLuis/1.0 (+https://github.com/LuisHC32/Examen-Transversal-Movil)'
      );
      expect(seenUrl).toContain('email=luis.hernandez%40novatechnology.site');

      // 403 de Nominatim: se registra en consola con el motivo y degrada a no_disponible
      setNominatimDepsForTest({
        fetchFn: jest.fn(async () => ({
          ok: false,
          status: 403,
          statusText: 'Forbidden',
          text: async () => 'Access blocked: invalid User-Agent',
        })) as unknown as typeof fetch,
        sleep: async () => undefined,
        minIntervalMs: 0,
      });

      const res403 = await request(app)
        .get('/geo/search?q=Temuco+Centro')
        .set('Authorization', `Bearer ${token}`);
      expect(res403.status).toBe(200);
      expect(res403.body).toEqual({ resultados: [], fuente: 'no_disponible' });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('HTTP 403 en /search: Access blocked: invalid User-Agent')
      );

      // 429 de Nominatim: también se registra en consola
      warnSpy.mockClear();
      setNominatimDepsForTest({
        fetchFn: jest.fn(async () => ({
          ok: false,
          status: 429,
          statusText: 'Too Many Requests',
          text: async () => 'Rate limit exceeded',
        })) as unknown as typeof fetch,
        sleep: async () => undefined,
        minIntervalMs: 0,
      });

      const res429 = await request(app)
        .get('/geo/reverse?lat=-33.0472&lon=-71.6127')
        .set('Authorization', `Bearer ${token}`);
      expect(res429.status).toBe(200);
      expect(res429.body).toEqual({ resultados: [], fuente: 'no_disponible' });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('HTTP 429 en /reverse: Rate limit exceeded')
      );
    } finally {
      warnSpy.mockRestore();
      if (prevUa === undefined) delete process.env.NOMINATIM_USER_AGENT;
      else process.env.NOMINATIM_USER_AGENT = prevUa;
      if (prevEmail === undefined) delete process.env.NOMINATIM_EMAIL;
      else process.env.NOMINATIM_EMAIL = prevEmail;
    }
  });
});
