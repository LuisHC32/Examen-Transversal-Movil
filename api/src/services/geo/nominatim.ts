import { GeoResultItem, getGeoCache, setGeoCache } from '../../repository/geoCacheRepository';

export const DEFAULT_NOMINATIM_USER_AGENT =
  'EventosHernandezLuis/1.0 (+https://github.com/LuisHC32/Examen-Transversal-Movil)';

export interface GeoResponse {
  resultados: GeoResultItem[];
  fuente: 'nominatim' | 'cache' | 'no_disponible';
}

export interface NominatimDependencies {
  fetchFn?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  baseUrl?: string;
  userAgent?: string;
  email?: string;
  minIntervalMs?: number;
  timeoutMs?: number;
}

// Cola interna para respetar la política de 1 petición por segundo hacia Nominatim
let lastRequestAt = 0;
let queueChain: Promise<unknown> = Promise.resolve();

function scheduleRateLimited<T>(
  fn: () => Promise<T>,
  minIntervalMs: number,
  sleep: (ms: number) => Promise<void>
): Promise<T> {
  const next = queueChain.then(async () => {
    const elapsed = Date.now() - lastRequestAt;
    if (lastRequestAt > 0 && elapsed < minIntervalMs) {
      await sleep(minIntervalMs - elapsed);
    }
    lastRequestAt = Date.now();
    return fn();
  });
  queueChain = next.catch(() => undefined);
  return next;
}

let testDeps: NominatimDependencies | null = null;
export function setNominatimDepsForTest(deps: NominatimDependencies | null): void {
  testDeps = deps;
  lastRequestAt = 0;
}

function getDeps(): Required<NominatimDependencies> {
  const configuredUa = (testDeps?.userAgent ?? process.env.NOMINATIM_USER_AGENT ?? '').trim();
  const configuredEmail = (testDeps?.email ?? process.env.NOMINATIM_EMAIL ?? '').trim();
  return {
    fetchFn: testDeps?.fetchFn ?? fetch,
    sleep: testDeps?.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
    baseUrl: (testDeps?.baseUrl ?? process.env.NOMINATIM_URL ?? 'https://nominatim.openstreetmap.org').replace(
      /\/+$/,
      ''
    ),
    userAgent: configuredUa || DEFAULT_NOMINATIM_USER_AGENT,
    email: configuredEmail,
    minIntervalMs: testDeps?.minIntervalMs ?? 1000,
    timeoutMs: testDeps?.timeoutMs ?? 5000,
  };
}

async function logAndThrowNominatimHttpError(
  endpoint: 'search' | 'reverse',
  res: Response
): Promise<never> {
  let bodySnippet = '';
  if (typeof res.text === 'function') {
    try {
      bodySnippet = (await res.text()).replace(/\s+/g, ' ').trim().slice(0, 300);
    } catch {
      bodySnippet = '';
    }
  }
  if (res.status === 403 || res.status === 429) {
    const motivo =
      bodySnippet ||
      res.statusText ||
      (res.status === 403
        ? 'Acceso denegado por política de uso de Nominatim (verifica NOMINATIM_USER_AGENT y NOMINATIM_EMAIL).'
        : 'Límite de peticiones de Nominatim excedido.');
    console.warn(`[Nominatim] HTTP ${res.status} en /${endpoint}: ${motivo}`);
  }
  throw new Error(`Nominatim ${endpoint} ${res.status}`);
}

function normalizeQueryKey(prefix: string, raw: string): string {
  return `${prefix}:${raw.trim().toLowerCase().replace(/\s+/g, ' ')}`.slice(0, 300);
}

export async function searchLocations(query: string): Promise<GeoResponse> {
  const key = normalizeQueryKey('search', query);
  const cached = await getGeoCache(key);
  if (cached) {
    return { resultados: cached, fuente: 'cache' };
  }

  const deps = getDeps();
  const params = new URLSearchParams({
    q: query.trim(),
    format: 'jsonv2',
    addressdetails: '1',
    limit: '5',
    'accept-language': 'es',
  });
  if (deps.email) {
    params.set('email', deps.email);
  }

  try {
    const resultados = await scheduleRateLimited(
      async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), deps.timeoutMs);
        try {
          const res = await deps.fetchFn(`${deps.baseUrl}/search?${params.toString()}`, {
            method: 'GET',
            headers: {
              'User-Agent': deps.userAgent,
              Accept: 'application/json',
            },
            signal: controller.signal,
          });

          if (!res.ok) {
            await logAndThrowNominatimHttpError('search', res);
          }

          const raw = (await res.json()) as Array<{
            display_name?: string;
            lat?: string;
            lon?: string;
          }>;

          if (!Array.isArray(raw)) return [];

          return raw
            .map((item) => {
              const latitude = Number(item.lat);
              const longitude = Number(item.lon);
              if (
                typeof item.display_name !== 'string' ||
                !Number.isFinite(latitude) ||
                !Number.isFinite(longitude)
              ) {
                return null;
              }
              return {
                nombre: item.display_name,
                latitude,
                longitude,
              };
            })
            .filter((x): x is GeoResultItem => x !== null);
        } finally {
          clearTimeout(timer);
        }
      },
      deps.minIntervalMs,
      deps.sleep
    );

    await setGeoCache(key, resultados, 7);
    return { resultados, fuente: 'nominatim' };
  } catch {
    return { resultados: [], fuente: 'no_disponible' };
  }
}

export async function reverseLocation(lat: number, lon: number): Promise<GeoResponse> {
  const roundedKey = `reverse:${lat.toFixed(4)},${lon.toFixed(4)}`;
  const cached = await getGeoCache(roundedKey);
  if (cached) {
    return { resultados: cached, fuente: 'cache' };
  }

  const deps = getDeps();
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    format: 'jsonv2',
    addressdetails: '1',
    'accept-language': 'es',
  });
  if (deps.email) {
    params.set('email', deps.email);
  }

  try {
    const resultados = await scheduleRateLimited(
      async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), deps.timeoutMs);
        try {
          const res = await deps.fetchFn(`${deps.baseUrl}/reverse?${params.toString()}`, {
            method: 'GET',
            headers: {
              'User-Agent': deps.userAgent,
              Accept: 'application/json',
            },
            signal: controller.signal,
          });
          if (!res.ok) {
            await logAndThrowNominatimHttpError('reverse', res);
          }
          const item = (await res.json()) as {
            display_name?: string;
            lat?: string;
            lon?: string;
          };
          if (typeof item?.display_name !== 'string') return [];
          const latitude = Number(item.lat ?? lat);
          const longitude = Number(item.lon ?? lon);
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];
          return [{ nombre: item.display_name, latitude, longitude }];
        } finally {
          clearTimeout(timer);
        }
      },
      deps.minIntervalMs,
      deps.sleep
    );

    await setGeoCache(roundedKey, resultados, 7);
    return { resultados, fuente: 'nominatim' };
  } catch {
    return { resultados: [], fuente: 'no_disponible' };
  }
}
