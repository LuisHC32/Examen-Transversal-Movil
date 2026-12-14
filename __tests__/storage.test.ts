import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearSession, saveSession } from '../src/services/session';
import { loadStoredEvents, saveStoredEvents } from '../src/services/storage';
import type { LocalEvent } from '../src/types/Event';

function makeEvent(overrides: Partial<LocalEvent> = {}): LocalEvent {
  return {
    id: 'local-1',
    remoteId: 10,
    ownerId: 1,
    titulo: 'Concierto de jazz',
    descripcion: 'Música en vivo',
    categoria: 'musica',
    etiquetas: ['jazz'],
    startsAt: '2026-12-20T20:00:00.000Z',
    endsAt: '2026-12-20T22:00:00.000Z',
    zonaHoraria: 'America/Santiago',
    lugar: 'Teatro Municipal',
    latitude: -33.44,
    longitude: -70.65,
    estado: 'publicado',
    visibilidad: 'publico',
    cupo: 50,
    provider: null,
    externalId: null,
    version: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    miAsistencia: null,
    asistentesConfirmados: 3,
    pendingSync: false,
    ...overrides,
  };
}

describe('Almacenamiento local de eventos (storage.ts)', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await clearSession();
  });

  it('guarda y lee eventos aislados por usuario', async () => {
    await saveSession('t1', { id: 1, nombre: 'Uno', email: 'u1@cl.cl', plan: 'free' });
    await saveStoredEvents([makeEvent({ id: 'ev-u1', titulo: 'Evento U1' })]);

    const loaded1 = await loadStoredEvents();
    expect(loaded1).toHaveLength(1);
    expect(loaded1[0].titulo).toBe('Evento U1');

    await saveSession('t2', { id: 2, nombre: 'Dos', email: 'u2@cl.cl', plan: 'free' });
    const loaded2 = await loadStoredEvents();
    expect(loaded2).toHaveLength(0);
  });

  it('descarta JSON corrupto o elementos inválidos al leer', async () => {
    await saveSession('t1', { id: 1, nombre: 'Uno', email: 'u1@cl.cl', plan: 'free' });
    await AsyncStorage.setItem('events:1', '{no-es-json');
    expect(await loadStoredEvents()).toEqual([]);

    await AsyncStorage.setItem(
      'events:1',
      JSON.stringify([
        makeEvent({ id: 'valido-1', titulo: 'Válido' }),
        { id: '', titulo: '' },
        { id: 'mal-estado', ownerId: 1, titulo: 'X', startsAt: '2026-12-20T10:00:00Z', endsAt: '2026-12-20T12:00:00Z', estado: 'roto' },
        null,
      ])
    );

    const validOnly = await loadStoredEvents();
    expect(validOnly).toHaveLength(1);
    expect(validOnly[0].id).toBe('valido-1');
  });
});
