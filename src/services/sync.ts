import AsyncStorage from '@react-native-async-storage/async-storage';
import { EVENT_MESSAGES } from '../constants/messages';
import type {
  AttendanceStatus,
  EventFormInput,
  EventStatus,
  LocalEvent,
  RemoteEvent,
} from '../types/Event';
import { ApiError, NetworkError } from './api';
import {
  changeEventStatusApi,
  createEventApi,
  deleteAttendanceApi,
  deleteEventApi,
  fetchChangesApi,
  updateEventApi,
  upsertAttendanceApi,
} from './eventsApi';
import { mergeEventConflict, reconcileLocalEvents } from './merge';
import { isOnline } from './network';
import {
  attachRemoteIdToQueuedOps,
  loadQueueRaw,
  markOperationFailed,
  QueueOperation,
  removeOperation,
  saveQueueRaw,
  withStorage,
} from './queue';
import { getActiveUser, storageKey } from './session';
import { fromRemoteEvent, loadStoredEvents, saveStoredEvents } from './storage';

export interface SyncResult {
  synced: number;
  discarded: number;
  conflicts: number;
  blocked: number;
  stoppedByRetryableError: boolean;
  nextRetryMs: number | null;
  conflictMessage: string | null;
}

export interface ProcessQueueOptions {
  sleep?: (ms: number) => Promise<void>;
  maxRetryPasses?: number;
  onConflict?: (message: string) => void;
  onEventsUpdated?: (events: LocalEvent[]) => void;
}

export function computeBackoffMs(attempt: number): number {
  const safeAttempt = Math.max(1, attempt);
  return Math.min(60000, 2000 * Math.pow(2, safeAttempt - 1));
}

export async function loadSyncCursor(): Promise<string | null> {
  if (!getActiveUser()) return null;
  return AsyncStorage.getItem(storageKey('cursor'));
}

export async function saveSyncCursor(iso: string): Promise<void> {
  if (!getActiveUser()) return;
  await AsyncStorage.setItem(storageKey('cursor'), iso);
}

function isRetryableError(err: unknown): boolean {
  if (err instanceof NetworkError) return true;
  if (err instanceof ApiError) {
    return err.status === 429 || err.status >= 500;
  }
  return false;
}

async function updateLocalEventsPendingFlags(
  remainingOps: QueueOperation[],
  onEventsUpdated?: (events: LocalEvent[]) => void
): Promise<void> {
  const pendingIds = new Set(remainingOps.map((op) => op.eventId));
  const current = await loadStoredEvents();
  const next = current.map((ev) => ({
    ...ev,
    pendingSync: pendingIds.has(ev.id),
  }));
  await saveStoredEvents(next);
  onEventsUpdated?.(next);
}

async function replaceLocalEvent(
  eventId: string,
  replacement: LocalEvent | null,
  onEventsUpdated?: (events: LocalEvent[]) => void
): Promise<void> {
  const current = await loadStoredEvents();
  let next: LocalEvent[];
  if (replacement === null) {
    next = current.filter((ev) => ev.id !== eventId);
  } else {
    const exists = current.some((ev) => ev.id === eventId);
    next = exists
      ? current.map((ev) => (ev.id === eventId ? replacement : ev))
      : [...current, replacement];
  }
  await saveStoredEvents(next);
  onEventsUpdated?.(next);
}

async function executeSingleOperation(
  op: QueueOperation,
  onConflict?: (message: string) => void,
  onEventsUpdated?: (events: LocalEvent[]) => void
): Promise<{ status: 'ok' | 'discarded' | 'conflict_discarded' }> {
  if (op.type === 'create') {
    const remote = await createEventApi(op.payload as unknown as EventFormInput & { clientId: string });
    const synced = fromRemoteEvent(remote, op.eventId);
    await replaceLocalEvent(op.eventId, synced, onEventsUpdated);
    await attachRemoteIdToQueuedOps(op.eventId, remote.id);
    return { status: 'ok' };
  }

  const events = await loadStoredEvents();
  const localEvent = events.find((e) => e.id === op.eventId);
  const remoteId = op.remoteId ?? localEvent?.remoteId;

  if (!remoteId) {
    // No existe en el servidor; descartar
    return { status: 'discarded' };
  }

  if (op.type === 'update') {
    try {
      const remote = await updateEventApi(remoteId, {
        ...(op.payload as Partial<EventFormInput>),
        baseVersion: op.baseVersion,
      });
      const synced = fromRemoteEvent(remote, op.eventId);
      await replaceLocalEvent(op.eventId, synced, onEventsUpdated);
      return { status: 'ok' };
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.codigo === 'CONFLICTO_VERSION') {
        const body = err.data as { actual?: RemoteEvent } | undefined;
        const actualRemote = body?.actual ?? null;

        if (!localEvent) {
          return { status: 'discarded' };
        }

        const merged = mergeEventConflict({
          localEvent,
          touchedFields: op.touchedFields ?? (Object.keys(op.payload) as Array<keyof EventFormInput>),
          remoteEvent: actualRemote,
        });

        if (merged.resolution === 'discarded') {
          await replaceLocalEvent(op.eventId, merged.event, onEventsUpdated);
          onConflict?.(merged.message);
          return { status: 'conflict_discarded' };
        }

        // Reintentar una única vez con la versión más reciente
        try {
          const retried = await updateEventApi(remoteId, {
            ...merged.patch,
            baseVersion: merged.baseVersion,
          });
          const synced = fromRemoteEvent(retried, op.eventId);
          await replaceLocalEvent(op.eventId, synced, onEventsUpdated);
          return { status: 'ok' };
        } catch (retryErr) {
          if (retryErr instanceof ApiError && retryErr.status >= 400 && retryErr.status < 500) {
            if (actualRemote) {
              await replaceLocalEvent(
                op.eventId,
                fromRemoteEvent(actualRemote, op.eventId),
                onEventsUpdated
              );
            }
            onConflict?.(EVENT_MESSAGES.conflictResolved);
            return { status: 'conflict_discarded' };
          }
          throw retryErr;
        }
      }
      throw err;
    }
  }

  if (op.type === 'delete') {
    await deleteEventApi(remoteId);
    await replaceLocalEvent(op.eventId, null, onEventsUpdated);
    return { status: 'ok' };
  }

  if (op.type === 'status') {
    const estado = op.payload.estado as EventStatus;
    const remote = await changeEventStatusApi(remoteId, estado);
    const synced = fromRemoteEvent(remote, op.eventId);
    await replaceLocalEvent(op.eventId, synced, onEventsUpdated);
    return { status: 'ok' };
  }

  if (op.type === 'attendance') {
    const estado = (op.payload.estado as AttendanceStatus | null) ?? null;
    if (estado === null) {
      await deleteAttendanceApi(remoteId);
    } else {
      const res = await upsertAttendanceApi(remoteId, estado);
      if (localEvent) {
        await replaceLocalEvent(
          op.eventId,
          {
            ...localEvent,
            miAsistencia: estado,
            asistentesConfirmados: res.asistentesConfirmados,
            pendingSync: false,
          },
          onEventsUpdated
        );
      }
    }
    return { status: 'ok' };
  }

  return { status: 'discarded' };
}

let activeSyncPromise: Promise<SyncResult> | null = null;

export async function processQueue(opts: ProcessQueueOptions = {}): Promise<SyncResult> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  const run = async (): Promise<SyncResult> => {
    const result: SyncResult = {
      synced: 0,
      discarded: 0,
      conflicts: 0,
      blocked: 0,
      stoppedByRetryableError: false,
      nextRetryMs: null,
      conflictMessage: null,
    };

    if (!getActiveUser() || !isOnline()) {
      const q = await withStorage(loadQueueRaw);
      result.blocked = q.filter((o) => o.bloqueada).length;
      return result;
    }

    const maxPasses = Math.max(1, opts.maxRetryPasses ?? 1);
    const sleep =
      opts.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

    for (let pass = 0; pass < maxPasses; pass += 1) {
      result.stoppedByRetryableError = false;
      result.nextRetryMs = null;

      while (true) {
        if (!getActiveUser() || !isOnline()) {
          break;
        }

        const queue = await withStorage(loadQueueRaw);
        const nextOp = queue.find((o) => !o.bloqueada);
        if (!nextOp) {
          break;
        }

        try {
          const outcome = await executeSingleOperation(
            nextOp,
            (msg) => {
              result.conflictMessage = msg;
              opts.onConflict?.(msg);
            },
            opts.onEventsUpdated
          );

          const remaining = await removeOperation(nextOp.opId);
          if (outcome.status === 'ok') {
            result.synced += 1;
          } else if (outcome.status === 'conflict_discarded') {
            result.conflicts += 1;
          } else {
            result.discarded += 1;
          }
          await updateLocalEventsPendingFlags(remaining, opts.onEventsUpdated);
        } catch (err) {
          if (isRetryableError(err)) {
            const updatedOp = await markOperationFailed(
              nextOp.opId,
              err instanceof Error ? err.message : 'Error temporal de red'
            );
            result.stoppedByRetryableError = true;
            if (updatedOp && !updatedOp.bloqueada) {
              result.nextRetryMs = computeBackoffMs(updatedOp.intentos);
            }
            break;
          }

          // Errores 4xx definitivos salen de la cola sin datos sensibles
          const remaining = await removeOperation(nextOp.opId);
          result.discarded += 1;
          if (
            err instanceof ApiError &&
            err.status === 409 &&
            (err.codigo === 'EVENTO_SOLO_LECTURA' || err.codigo === 'TRANSICION_INVALIDA')
          ) {
            result.conflicts += 1;
            result.conflictMessage = EVENT_MESSAGES.conflictResolved;
            opts.onConflict?.(EVENT_MESSAGES.conflictResolved);
          }
          await updateLocalEventsPendingFlags(remaining, opts.onEventsUpdated);
        }
      }

      if (!result.stoppedByRetryableError || result.nextRetryMs === null || pass + 1 >= maxPasses) {
        break;
      }

      await sleep(result.nextRetryMs);
    }

    const finalQueue = await withStorage(loadQueueRaw);
    result.blocked = finalQueue.filter((o) => o.bloqueada).length;
    return result;
  };

  activeSyncPromise = run().finally(() => {
    activeSyncPromise = null;
  });

  return activeSyncPromise;
}

export async function reconcileWithServer(
  onEventsUpdated?: (events: LocalEvent[]) => void
): Promise<{ events: LocalEvent[]; discardedConflicts: number } | null> {
  if (!getActiveUser() || !isOnline()) {
    return null;
  }

  const cursor = await loadSyncCursor();
  const changes = await fetchChangesApi(cursor ?? undefined);

  const [localEvents, queue] = await Promise.all([loadStoredEvents(), withStorage(loadQueueRaw)]);
  const pendingIds = new Set(queue.map((op) => op.eventId));

  // Si un evento remoto fue borrado, quitar también sus operaciones pendientes locales
  const deletedRemoteIds = new Set(changes.eliminados.map((d) => d.id));
  if (deletedRemoteIds.size > 0) {
    const cleanedQueue = queue.filter((op) => !(op.remoteId && deletedRemoteIds.has(op.remoteId)));
    if (cleanedQueue.length !== queue.length) {
      await withStorage(() => saveQueueRaw(cleanedQueue));
    }
  }

  const reconciled = reconcileLocalEvents(localEvents, changes, pendingIds);
  await saveStoredEvents(reconciled.events);
  await saveSyncCursor(changes.ahora);
  onEventsUpdated?.(reconciled.events);
  return reconciled;
}
