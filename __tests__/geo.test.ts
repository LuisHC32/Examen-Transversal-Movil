import AsyncStorage from '@react-native-async-storage/async-storage';
import { mapLinks, searchLocations } from '../src/services/geo';
import { setOnline } from '../src/services/network';
import { clearSession, saveSession } from '../src/services/session';

describe('Ubicación y mapas en la app (geo.ts)', () => {
  const originalFetch = global.fetch;

  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    await clearSession();
    setOnline(true);
    await saveSession('jwt-1', { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'free' });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('busca ubicaciones, guarda caché local y falla limpio si el servicio no responde', async () => {
    const fetchMock = jest.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      text: async () =>
        JSON.stringify({
          fuente: 'nominatim',
          resultados: [{ nombre: 'Parque O’Higgins, Santiago', latitude: -33.464, longitude: -70.66 }],
        }),
    }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const r1 = await searchLocations('Parque O Higgins');
    expect(r1.fuente).toBe('nominatim');
    expect(r1.resultados).toHaveLength(1);

    // Segunda búsqueda reutiliza caché local sin tocar fetch
    const r2 = await searchLocations('parque   o higgins');
    expect(r2.fuente).toBe('cache');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Error de red responde limpio sin lanzar excepción
    global.fetch = jest.fn(async () => {
      throw new Error('sin red');
    }) as unknown as typeof fetch;
    const failed = await searchLocations('Otro destino remoto');
    expect(failed).toEqual({ resultados: [], fuente: 'no_disponible' });
  });

  it('construye enlaces válidos de OpenStreetMap y esquema geo:', () => {
    const links = mapLinks(-33.4378, -70.6504, 'Plaza de Armas');
    expect(links.osmUrl).toBe(
      'https://www.openstreetmap.org/?mlat=-33.437800&mlon=-70.650400#map=16/-33.437800/-70.650400'
    );
    expect(links.geoUri).toContain('geo:-33.437800,-70.650400');
    expect(links.geoUri).toContain('Plaza%20de%20Armas');
  });
});
