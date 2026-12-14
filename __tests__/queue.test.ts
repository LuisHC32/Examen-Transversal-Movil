import AsyncStorage from '@react-native-async-storage/async-storage';
import { setOnline } from '../src/services/network';
import {
  enqueueOperation,
  loadQueue,
  MAX_QUEUE_ATTEMPTS,
  withStorage,
} from '../src/services/queue';
import { clearSession, saveSession } from '../src/services/session';
import { saveStoredEvents } from '../src/services/storage';
import { computeBackoffMs, processQueue } from '../src/services/sync';
import type { LocalEvent } from '../src/types/Event';

function makeLocalEvent(overrides: Partial<LocalEvent> = {}): LocalEvent {
  return {
    id: 'local-1',
    clientId: '11111111-1111-4111-8111-111111111111',
    ownerId: 1,
    titulo: 'Evento cola',
    descripcion: '',
    categoria: 'general',
    etiquetas: [],
    startsAt: '2026-12-20T18:00:00.000Z',
    endsAt: '2026-12-20T20:00:00.000Z',
    zonaHoraria: 'America/Santiago',
    lugar: null,
    latitude: null,
    longitude: null,
    estado: 'borrador',
    visibilidad: 'privado',
    cupo: null,
    provider: null,
    externalId: null,
    version: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    miAsistencia: null,
    asistentesConfirmados: 0,
    pendingSync: true,
    ...overrides,
  };
}

describe('Cola de operaciones offline (queue.ts)', () => {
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

  it('compacta update sobre create pendiente y elimina operaciones si se borra algo nunca enviado', async () => {
    await enqueueOperation({
      type: 'create',
      eventId: 'local-1',
      payload: { titulo: 'Original', clientId: '11111111-1111-4111-8111-111111111111' },
    });

    await enqueueOperation({
      type: 'update',
      eventId: 'local-1',
      payload: { titulo: 'Actualizado antes de subir' },
      touchedFields: ['titulo'],
    });

    let q = await loadQueue();
    expect(q).toHaveLength(1);
    expect(q[0].type).toBe('create');
    expect(q[0].payload.titulo).toBe('Actualizado antes de subir');

    // Al eliminar un evento nunca sincronizado desaparecen todas sus operaciones
    await enqueueOperation({
      type: 'delete',
      eventId: 'local-1',
      payload: {},
    });

    q = await loadQueue();
    expect(q).toHaveLength(0);
  });

  it('persiste en AsyncStorage al simular reinicio de la app y ejecuta serialmente con withStorage', async () => {
    const order: number[] = [];
    await Promise.all([
      withStorage(async () => {
        await new Promise((r) => setTimeout(r, 15));
        order.push(1);
      }),
      withStorage(async () => {
        order.push(2);
      }),
    ]);
    expect(order).toEqual([1, 2]);

    await enqueueOperation({
      type: 'create',
      eventId: 'local-persist',
      payload: { titulo: 'Sobrevive reinicio' },
    });

    // Releer directamente de AsyncStorage (como al reiniciar la app)
    const raw = await AsyncStorage.getItem('queue:1');
    expect(raw).toContain('Sobrevive reinicio');
    const reloaded = await loadQueue();
    expect(reloaded).toHaveLength(1);
  });

  it('descarta errores 4xx, detiene en 5xx con retroceso exponencial y bloquea tras 8 intentos', async () => {
    await saveStoredEvents([
      makeLocalEvent({ id: 'ev-400', remoteId: 50 }),
      makeLocalEvent({ id: 'ev-500', remoteId: 51 }),
    ]);

    await enqueueOperation({
      type: 'update',
      eventId: 'ev-400',
      remoteId: 50,
      payload: { titulo: 'Malo' },
      baseVersion: 1,
    });
    await enqueueOperation({
      type: 'update',
      eventId: 'ev-500',
      remoteId: 51,
      payload: { titulo: 'Falla temporal' },
      baseVersion: 1,
    });

    global.fetch = jest.fn(async (url: string) => {
      if (url.includes('/events/50')) {
        return {
          ok: false,
          status: 400,
          headers: { get: () => 'application/json' },
          text: async () => JSON.stringify({ error: 'Validación fallida' }),
        };
      }
      return {
        ok: false,
        status: 503,
        headers: { get: () => 'application/json' },
        text: async () => JSON.stringify({ error: 'Servicio no disponible' }),
      };
    }) as unknown as typeof fetch;

    const sleepDelays: number[] = [];
    const res = await processQueue({
      maxRetryPasses: MAX_QUEUE_ATTEMPTS,
      sleep: async (ms) => {
        sleepDelays.push(ms);
      },
    });

    expect(res.discarded).toBe(1);
    expect(res.blocked).toBe(1);
    expect(sleepDelays).toEqual([2000, 4000, 8000, 16000, 32000, 60000, 60000]);
    expect(computeBackoffMs(1)).toBe(2000);
    expect(computeBackoffMs(6)).toBe(60000);

    const remaining = await loadQueue();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].eventId).toBe('ev-500');
    expect(remaining[0].intentos).toBe(MAX_QUEUE_ATTEMPTS);
    expect(remaining[0].bloqueada).toBe(true);
  });
});
