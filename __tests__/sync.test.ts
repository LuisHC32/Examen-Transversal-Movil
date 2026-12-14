import AsyncStorage from '@react-native-async-storage/async-storage';
import { setOnline } from '../src/services/network';
import { enqueueOperation, loadQueue } from '../src/services/queue';
import { clearSession, saveSession } from '../src/services/session';
import { loadStoredEvents, saveStoredEvents } from '../src/services/storage';
import { loadSyncCursor, processQueue, reconcileWithServer } from '../src/services/sync';
import type { LocalEvent } from '../src/types/Event';

function makeLocalEvent(overrides: Partial<LocalEvent> = {}): LocalEvent {
  return {
    id: 'local-abc',
    clientId: '33333333-3333-4333-8333-333333333333',
    ownerId: 1,
    titulo: 'Evento offline',
    descripcion: 'Creado sin red',
    categoria: 'general',
    etiquetas: [],
    startsAt: '2026-12-20T18:00:00.000Z',
    endsAt: '2026-12-20T20:00:00.000Z',
    zonaHoraria: 'America/Santiago',
    lugar: 'Centro',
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

describe('Sincronización y reconciliación (sync.ts)', () => {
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

  it('asigna remoteId tras create con clientId y propaga remoteId al cambio de estado en cola', async () => {
    const ev = makeLocalEvent();
    await saveStoredEvents([ev]);

    await enqueueOperation({
      type: 'create',
      eventId: ev.id,
      payload: {
        clientId: ev.clientId,
        titulo: ev.titulo,
        descripcion: ev.descripcion,
        categoria: ev.categoria,
        etiquetas: [],
        startsAt: ev.startsAt,
        endsAt: ev.endsAt,
        zonaHoraria: ev.zonaHoraria,
        lugar: ev.lugar,
        latitude: null,
        longitude: null,
        visibilidad: ev.visibilidad,
        cupo: null,
      },
    });
    await enqueueOperation({
      type: 'status',
      eventId: ev.id,
      payload: { estado: 'publicado' },
    });

    const calls: string[] = [];
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (init?.method === 'POST' && url.endsWith('/events')) {
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              event: { ...ev, id: 77, estado: 'borrador', version: 1 },
            }),
        };
      }
      if (init?.method === 'POST' && url.endsWith('/events/77/status')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              event: { ...ev, id: 77, estado: 'publicado', version: 2 },
            }),
        };
      }
      throw new Error(`URL inesperada: ${url}`);
    }) as unknown as typeof fetch;

    const result = await processQueue();
    expect(result.synced).toBe(2);
    expect(await loadQueue()).toHaveLength(0);
    expect(calls).toEqual([
      'POST http://localhost:3000/events',
      'POST http://localhost:3000/events/77/status',
    ]);

    const stored = await loadStoredEvents();
    expect(stored[0].remoteId).toBe(77);
    expect(stored[0].estado).toBe('publicado');
    expect(stored[0].pendingSync).toBe(false);
  });

  it('resuelve 409 CONFLICTO_VERSION mezclando campos locales y reintentando una vez con la versión actual', async () => {
    const ev = makeLocalEvent({
      id: 'ev-conf',
      remoteId: 88,
      titulo: 'Mi cambio local',
      version: 1,
    });
    await saveStoredEvents([ev]);
    await enqueueOperation({
      type: 'update',
      eventId: ev.id,
      remoteId: 88,
      payload: { titulo: 'Mi cambio local' },
      touchedFields: ['titulo'],
      baseVersion: 1,
    });

    let patchCalls = 0;
    global.fetch = jest.fn(async (_url: string, init?: RequestInit) => {
      patchCalls += 1;
      const body = JSON.parse(String(init?.body));
      if (patchCalls === 1) {
        expect(body.baseVersion).toBe(1);
        return {
          ok: false,
          status: 409,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              error: 'Conflicto',
              codigo: 'CONFLICTO_VERSION',
              actual: {
                ...ev,
                id: 88,
                titulo: 'Remoto viejo',
                descripcion: 'Editado desde otro teléfono',
                version: 2,
                estado: 'publicado',
              },
            }),
        };
      }
      expect(body.baseVersion).toBe(2);
      expect(body.titulo).toBe('Mi cambio local');
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () =>
          JSON.stringify({
            event: {
              ...ev,
              id: 88,
              titulo: 'Mi cambio local',
              descripcion: 'Editado desde otro teléfono',
              version: 3,
              estado: 'publicado',
            },
          }),
      };
    }) as unknown as typeof fetch;

    const result = await processQueue();
    expect(result.synced).toBe(1);
    expect(patchCalls).toBe(2);

    const stored = await loadStoredEvents();
    expect(stored[0].titulo).toBe('Mi cambio local');
    expect(stored[0].descripcion).toBe('Editado desde otro teléfono');
    expect(stored[0].version).toBe(3);
  });

  it('reconcilia eventos y eliminados desde /events/changes y guarda el cursor', async () => {
    await saveStoredEvents([makeLocalEvent({ id: 'ev-del', remoteId: 5, pendingSync: false })]);

    global.fetch = jest.fn(async (url: string) => {
      expect(url).toContain('/events/changes');
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () =>
          JSON.stringify({
            eventos: [
              {
                ...makeLocalEvent({ id: 'new-remote', titulo: 'Creado en otro dispositivo' }),
                id: 99,
              },
            ],
            eliminados: [{ id: 5, updatedAt: '2026-12-10T10:00:00.000Z' }],
            asistencias: [],
            ahora: '2026-12-10T10:01:00.000Z',
          }),
      };
    }) as unknown as typeof fetch;

    await reconcileWithServer();

    const stored = await loadStoredEvents();
    expect(stored).toHaveLength(1);
    expect(stored[0].remoteId).toBe(99);
    expect(await loadSyncCursor()).toBe('2026-12-10T10:01:00.000Z');
  });
});
