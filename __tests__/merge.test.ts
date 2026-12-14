import { EVENT_MESSAGES } from '../src/constants/messages';
import { mergeEventConflict, reconcileLocalEvents } from '../src/services/merge';
import type { LocalEvent, RemoteEvent } from '../src/types/Event';

const BASE_LOCAL: LocalEvent = {
  id: 'ev-1',
  remoteId: 10,
  ownerId: 1,
  titulo: 'Título local editado',
  descripcion: 'Descripción antigua',
  categoria: 'cultura',
  etiquetas: ['arte'],
  startsAt: '2026-12-20T18:00:00.000Z',
  endsAt: '2026-12-20T20:00:00.000Z',
  zonaHoraria: 'America/Santiago',
  lugar: 'Museo',
  latitude: null,
  longitude: null,
  estado: 'borrador',
  visibilidad: 'privado',
  cupo: 20,
  provider: null,
  externalId: null,
  version: 1,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-05T10:00:00.000Z',
  miAsistencia: null,
  asistentesConfirmados: 0,
  pendingSync: true,
};

const BASE_REMOTE: RemoteEvent = {
  id: 10,
  ownerId: 1,
  clientId: null,
  titulo: 'Título remoto viejo',
  descripcion: 'Descripción actualizada desde otro dispositivo',
  categoria: 'cultura',
  etiquetas: ['arte'],
  startsAt: '2026-12-20T18:00:00.000Z',
  endsAt: '2026-12-20T20:00:00.000Z',
  zonaHoraria: 'America/Santiago',
  lugar: 'Teatro Nuevo',
  latitude: null,
  longitude: null,
  estado: 'publicado',
  visibilidad: 'publico',
  cupo: 25,
  provider: null,
  externalId: null,
  version: 2,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-06T10:00:00.000Z',
  miAsistencia: null,
  asistentesConfirmados: 4,
};

describe('Resolución de conflictos y mezcla (merge.ts)', () => {
  it('mantiene el cambio local en los campos tocados, conserva el resto del servidor y nunca sobrescribe estado', () => {
    const result = mergeEventConflict({
      localEvent: BASE_LOCAL,
      touchedFields: ['titulo'],
      remoteEvent: BASE_REMOTE,
    });

    expect(result.resolution).toBe('merged');
    if (result.resolution === 'merged') {
      expect(result.baseVersion).toBe(2);
      expect(result.patch).toEqual({ titulo: 'Título local editado' });
      expect(result.event.titulo).toBe('Título local editado');
      expect(result.event.descripcion).toBe('Descripción actualizada desde otro dispositivo');
      expect(result.event.lugar).toBe('Teatro Nuevo');
      // El estado siempre prevalece desde el servidor
      expect(result.event.estado).toBe('publicado');
    }
  });

  it('descarta el cambio local y avisa cuando el evento remoto está cancelado, finalizado o eliminado', () => {
    const cancelled = mergeEventConflict({
      localEvent: BASE_LOCAL,
      touchedFields: ['titulo'],
      remoteEvent: { ...BASE_REMOTE, estado: 'cancelado' },
    });
    expect(cancelled.resolution).toBe('discarded');
    if (cancelled.resolution === 'discarded') {
      expect(cancelled.message).toBe(EVENT_MESSAGES.conflictResolved);
      expect(cancelled.event?.estado).toBe('cancelado');
      expect(cancelled.event?.titulo).toBe('Título remoto viejo');
    }

    const deleted = mergeEventConflict({
      localEvent: BASE_LOCAL,
      touchedFields: ['titulo'],
      remoteEvent: null,
    });
    expect(deleted.resolution).toBe('discarded');
    if (deleted.resolution === 'discarded') {
      expect(deleted.event).toBeNull();
      expect(deleted.message).toBe(EVENT_MESSAGES.conflictResolved);
    }
  });

  it('reconcileLocalEvents aplica eliminaciones y cambios del servidor respetando pendientes locales', () => {
    const local2: LocalEvent = {
      ...BASE_LOCAL,
      id: 'ev-2',
      remoteId: 20,
      titulo: 'Pendiente local',
      pendingSync: true,
    };

    const reconciled = reconcileLocalEvents(
      [BASE_LOCAL, local2],
      {
        eventos: [{ ...BASE_REMOTE, id: 20, titulo: 'Remoto en conflicto', estado: 'publicado' }],
        eliminados: [{ id: 10, updatedAt: '2026-12-07T00:00:00.000Z' }],
        asistencias: [],
      },
      new Set(['ev-1', 'ev-2'])
    );

    expect(reconciled.discardedConflicts).toBe(1);
    expect(reconciled.events.map((e) => e.id)).toEqual(['ev-2']);
    expect(reconciled.events[0].titulo).toBe('Pendiente local');
  });
});
