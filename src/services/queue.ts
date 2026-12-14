import AsyncStorage from '@react-native-async-storage/async-storage';
import type { EditableEventField } from './merge';
import { storageKey } from './session';
import { generateUuidV4 } from './storage';

export type QueueOperationType = 'create' | 'update' | 'delete' | 'status' | 'attendance';

export interface QueueOperation {
  opId: string;
  type: QueueOperationType;
  eventId: string;
  remoteId?: number;
  payload: Record<string, unknown>;
  touchedFields?: EditableEventField[];
  baseVersion?: number;
  createdAt: string;
  intentos: number;
  bloqueada?: boolean;
  ultimoError?: string;
}

export const MAX_QUEUE_ATTEMPTS = 8;

// Exclusión mutua para evitar carreras sobre AsyncStorage / cola
let storageLock: Promise<unknown> = Promise.resolve();

export function withStorage<T>(fn: () => Promise<T>): Promise<T> {
  const next = storageLock.then(fn, fn);
  storageLock = next.catch(() => undefined);
  return next;
}

export async function loadQueueRaw(): Promise<QueueOperation[]> {
  const key = storageKey('queue');
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueueOperation =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as QueueOperation).opId === 'string' &&
        typeof (item as QueueOperation).type === 'string' &&
        typeof (item as QueueOperation).eventId === 'string'
    );
  } catch {
    return [];
  }
}

export async function saveQueueRaw(ops: QueueOperation[]): Promise<void> {
  const key = storageKey('queue');
  await AsyncStorage.setItem(key, JSON.stringify(ops));
}

export async function loadQueue(): Promise<QueueOperation[]> {
  return withStorage(loadQueueRaw);
}

export function compactQueueWithOperation(
  queue: QueueOperation[],
  incoming: QueueOperation
): QueueOperation[] {
  const ops = queue.map((op) => ({ ...op, payload: { ...op.payload } }));

  if (incoming.type === 'update') {
    const createIdx = ops.findIndex(
      (op) => op.eventId === incoming.eventId && op.type === 'create'
    );
    if (createIdx >= 0) {
      ops[createIdx] = {
        ...ops[createIdx],
        payload: { ...ops[createIdx].payload, ...incoming.payload },
      };
      return ops;
    }

    const updateIdx = ops.findIndex(
      (op) => op.eventId === incoming.eventId && op.type === 'update'
    );
    if (updateIdx >= 0) {
      const mergedFields = Array.from(
        new Set([
          ...(ops[updateIdx].touchedFields ?? []),
          ...(incoming.touchedFields ?? []),
        ])
      );
      ops[updateIdx] = {
        ...ops[updateIdx],
        payload: { ...ops[updateIdx].payload, ...incoming.payload },
        touchedFields: mergedFields,
        bloqueada: false,
        intentos: 0,
      };
      return ops;
    }
  }

  if (incoming.type === 'delete') {
    const hasPendingCreate = ops.some(
      (op) => op.eventId === incoming.eventId && op.type === 'create'
    );
    const withoutEvent = ops.filter((op) => op.eventId !== incoming.eventId);
    if (hasPendingCreate && !incoming.remoteId) {
      // Nunca llegó a la API: eliminar todas sus operaciones pendientes
      return withoutEvent;
    }
    return [...withoutEvent, incoming];
  }

  if (incoming.type === 'status') {
    const filtered = ops.filter(
      (op) => !(op.eventId === incoming.eventId && op.type === 'status')
    );
    return [...filtered, incoming];
  }

  if (incoming.type === 'attendance') {
    const filtered = ops.filter(
      (op) => !(op.eventId === incoming.eventId && op.type === 'attendance')
    );
    return [...filtered, incoming];
  }

  return [...ops, incoming];
}

export async function enqueueOperation(
  input: Omit<QueueOperation, 'opId' | 'createdAt' | 'intentos'> & {
    opId?: string;
    createdAt?: string;
  }
): Promise<QueueOperation[]> {
  return withStorage(async () => {
    const current = await loadQueueRaw();
    const op: QueueOperation = {
      ...input,
      opId: input.opId ?? generateUuidV4(),
      createdAt: input.createdAt ?? new Date().toISOString(),
      intentos: 0,
      bloqueada: false,
    };
    const compacted = compactQueueWithOperation(current, op);
    await saveQueueRaw(compacted);
    return compacted;
  });
}

export async function removeOperation(opId: string): Promise<QueueOperation[]> {
  return withStorage(async () => {
    const current = await loadQueueRaw();
    const next = current.filter((op) => op.opId !== opId);
    await saveQueueRaw(next);
    return next;
  });
}

export async function attachRemoteIdToQueuedOps(
  eventId: string,
  remoteId: number
): Promise<void> {
  await withStorage(async () => {
    const current = await loadQueueRaw();
    let changed = false;
    const next = current.map((op) => {
      if (op.eventId === eventId && op.remoteId !== remoteId) {
        changed = true;
        return { ...op, remoteId };
      }
      return op;
    });
    if (changed) {
      await saveQueueRaw(next);
    }
  });
}

export async function markOperationFailed(
  opId: string,
  errorMessage: string
): Promise<QueueOperation | null> {
  return withStorage(async () => {
    const current = await loadQueueRaw();
    let updated: QueueOperation | null = null;
    const next = current.map((op) => {
      if (op.opId !== opId) return op;
      const intentos = op.intentos + 1;
      updated = {
        ...op,
        intentos,
        bloqueada: intentos >= MAX_QUEUE_ATTEMPTS,
        ultimoError: errorMessage,
      };
      return updated;
    });
    await saveQueueRaw(next);
    return updated;
  });
}

export async function unblockBlockedOperations(): Promise<QueueOperation[]> {
  return withStorage(async () => {
    const current = await loadQueueRaw();
    const next = current.map((op) =>
      op.bloqueada ? { ...op, bloqueada: false, intentos: 0, ultimoError: undefined } : op
    );
    await saveQueueRaw(next);
    return next;
  });
}

export async function getQueueStats(): Promise<{ pending: number; blocked: number }> {
  const ops = await loadQueue();
  const blocked = ops.filter((o) => o.bloqueada).length;
  return { pending: ops.length, blocked };
}
