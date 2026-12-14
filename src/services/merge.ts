import { EVENT_MESSAGES } from '../constants/messages';
import {
  AttendanceStatus,
  EventFormInput,
  isFinalEventStatus,
  LocalEvent,
  RemoteEvent,
} from '../types/Event';
import { fromRemoteEvent } from './storage';

export type EditableEventField = keyof EventFormInput;

export interface ConflictMergeInput {
  localEvent: LocalEvent;
  touchedFields: EditableEventField[];
  remoteEvent: RemoteEvent | null;
}

export type ConflictMergeResult =
  | {
      resolution: 'discarded';
      event: LocalEvent | null;
      message: string;
    }
  | {
      resolution: 'merged';
      event: LocalEvent;
      patch: Partial<EventFormInput>;
      baseVersion: number;
    };

const EDITABLE_KEYS: ReadonlySet<EditableEventField> = new Set([
  'titulo',
  'descripcion',
  'categoria',
  'etiquetas',
  'startsAt',
  'endsAt',
  'zonaHoraria',
  'lugar',
  'latitude',
  'longitude',
  'visibilidad',
  'cupo',
]);

export function mergeEventConflict(input: ConflictMergeInput): ConflictMergeResult {
  const { localEvent, touchedFields, remoteEvent } = input;

  // Si fue eliminado en el servidor o está en estado final, el cambio local se descarta
  if (!remoteEvent || remoteEvent.deletedAt) {
    return {
      resolution: 'discarded',
      event: null,
      message: EVENT_MESSAGES.conflictResolved,
    };
  }

  const mappedRemote = fromRemoteEvent(remoteEvent, localEvent.id);
  if (isFinalEventStatus(remoteEvent.estado)) {
    return {
      resolution: 'discarded',
      event: mappedRemote,
      message: EVENT_MESSAGES.conflictResolved,
    };
  }

  // Aplicar únicamente los campos tocados por el usuario; estado siempre viene del servidor
  const patch: Partial<EventFormInput> = {};
  const merged: LocalEvent = {
    ...mappedRemote,
    pendingSync: true,
  };

  for (const field of touchedFields) {
    if (!EDITABLE_KEYS.has(field)) continue;
    const localVal = localEvent[field];
    (patch as Record<string, unknown>)[field] = localVal;
    (merged as unknown as Record<string, unknown>)[field] = localVal;
  }

  // Asegurar que las coordenadas se mantengan consistentes si se tocó alguna
  if (touchedFields.includes('latitude') || touchedFields.includes('longitude')) {
    patch.latitude = localEvent.latitude;
    patch.longitude = localEvent.longitude;
    merged.latitude = localEvent.latitude;
    merged.longitude = localEvent.longitude;
  }

  return {
    resolution: 'merged',
    event: merged,
    patch,
    baseVersion: remoteEvent.version,
  };
}

export interface ServerChangesInput {
  eventos: RemoteEvent[];
  eliminados: Array<{ id: number; updatedAt: string }>;
  asistencias: Array<{ eventId: number; estado: AttendanceStatus; updatedAt: string }>;
}

export function reconcileLocalEvents(
  localEvents: LocalEvent[],
  changes: ServerChangesInput,
  pendingEventIds: ReadonlySet<string>
): { events: LocalEvent[]; discardedConflicts: number } {
  const deletedRemoteIds = new Set(changes.eliminados.map((d) => d.id));
  let discardedConflicts = 0;

  const byLocalId = new Map<string, LocalEvent>();
  const localIdByRemoteId = new Map<number, string>();

  for (const ev of localEvents) {
    if (ev.remoteId && deletedRemoteIds.has(ev.remoteId)) {
      if (pendingEventIds.has(ev.id)) {
        discardedConflicts += 1;
      }
      continue;
    }
    byLocalId.set(ev.id, ev);
    if (ev.remoteId) {
      localIdByRemoteId.set(ev.remoteId, ev.id);
    }
  }

  for (const remote of changes.eventos) {
    if (deletedRemoteIds.has(remote.id)) continue;
    const existingLocalId = localIdByRemoteId.get(remote.id);
    const existing = existingLocalId ? byLocalId.get(existingLocalId) : undefined;

    if (existing && pendingEventIds.has(existing.id)) {
      if (isFinalEventStatus(remote.estado)) {
        byLocalId.set(existing.id, fromRemoteEvent(remote, existing.id));
        discardedConflicts += 1;
      }
      // Si tiene cambios locales pendientes y no está final, se conservarán hasta resolver en sync
      continue;
    }

    const mapped = fromRemoteEvent(remote, existingLocalId);
    byLocalId.set(mapped.id, mapped);
    localIdByRemoteId.set(remote.id, mapped.id);
  }

  for (const att of changes.asistencias) {
    const localId = localIdByRemoteId.get(att.eventId);
    if (!localId) continue;
    const ev = byLocalId.get(localId);
    if (!ev || pendingEventIds.has(localId)) continue;
    byLocalId.set(localId, { ...ev, miAsistencia: att.estado });
  }

  const events = Array.from(byLocalId.values()).sort(
    (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
  );

  return { events, discardedConflicts };
}
