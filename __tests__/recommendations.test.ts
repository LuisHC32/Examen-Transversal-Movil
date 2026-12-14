import AsyncStorage from '@react-native-async-storage/async-storage';
import { setOnline } from '../src/services/network';
import { computeLocalRecommendations, fetchSimilarEvents } from '../src/services/recommendations';
import { clearSession, saveSession } from '../src/services/session';
import type { LocalEvent } from '../src/types/Event';

function makeEv(overrides: Partial<LocalEvent>): LocalEvent {
  return {
    id: 'ev-base',
    remoteId: 1,
    ownerId: 1,
    titulo: 'Concierto de jazz',
    descripcion: '',
    categoria: 'musica',
    etiquetas: ['jazz', 'envivo'],
    startsAt: '2026-12-20T20:00:00.000Z',
    endsAt: '2026-12-20T22:00:00.000Z',
    zonaHoraria: 'America/Santiago',
    lugar: 'Teatro',
    latitude: -33.44,
    longitude: -70.65,
    estado: 'publicado',
    visibilidad: 'publico',
    cupo: null,
    provider: null,
    externalId: null,
    version: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    miAsistencia: null,
    asistentesConfirmados: 0,
    pendingSync: false,
    ...overrides,
  };
}

describe('Motor local y respaldo offline de recomendaciones (recommendations.ts)', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await clearSession();
    setOnline(false);
    await saveSession('jwt-1', { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'free' });
  });

  afterEach(() => {
    setOnline(true);
  });

  it('ordena eventos similares por puntaje y funciona sin conexión sobre eventos guardados', async () => {
    const base = makeEv({ id: 'base', remoteId: 1 });
    const pool: LocalEvent[] = [
      base,
      makeEv({
        id: 'cerca',
        remoteId: 2,
        titulo: 'Jazz cercano',
        categoria: 'musica',
        etiquetas: ['jazz', 'envivo'],
        latitude: -33.441,
        longitude: -70.651,
        startsAt: '2026-12-21T20:00:00.000Z',
      }),
      makeEv({
        id: 'lejos',
        remoteId: 3,
        titulo: 'Otro deporte',
        categoria: 'deporte',
        etiquetas: ['running'],
        latitude: -36.8,
        longitude: -73.0,
        startsAt: '2026-12-25T20:00:00.000Z',
      }),
      makeEv({
        id: 'privado',
        remoteId: 4,
        titulo: 'Privado excluido',
        visibilidad: 'privado',
      }),
    ];

    const local = computeLocalRecommendations(base, pool, 'free', new Date('2026-12-15T00:00:00Z'));
    expect(local).toHaveLength(2);
    expect(local[0].evento.titulo).toBe('Jazz cercano');
    expect(local[0].puntaje).toBeGreaterThan(local[1].puntaje);

    const offline = await fetchSimilarEvents(base, pool, 'free');
    expect(offline.offlineFallback).toBe(true);
    expect(offline.fuente).toBe('dispositivo');
  });
});
