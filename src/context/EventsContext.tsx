import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { EVENT_MESSAGES, SYNC_MESSAGES } from '../constants/messages';
import { fetchEventsApi } from '../services/eventsApi';
import type { EditableEventField } from '../services/merge';
import { isOnline, subscribeOnline } from '../services/network';
import {
  enqueueOperation,
  getQueueStats,
  unblockBlockedOperations,
} from '../services/queue';
import type { RealtimeEnvelope } from '../services/realtime';
import { rescheduleLocalReminders } from '../services/reminders';
import {
  fromRemoteEvent,
  generateUuidV4,
  loadExploreCache,
  loadStoredEvents,
  saveExploreCache,
  saveStoredEvents,
} from '../services/storage';
import { processQueue, reconcileWithServer, saveSyncCursor } from '../services/sync';
import type {
  AttendanceStatus,
  EventFormInput,
  EventMutation,
  EventStatus,
  LocalEvent,
  RemoteEvent,
} from '../types/Event';
import { useAuth } from './AuthContext';
import { usePreferences } from './PreferencesContext';

export interface EventsContextValue {
  events: LocalEvent[];
  exploreEvents: LocalEvent[];
  loading: boolean;
  refreshing: boolean;
  online: boolean;
  syncing: boolean;
  pendingCount: number;
  blockedCount: number;
  lastSyncedCount: number;
  notice: string | null;
  clearNotice: () => void;
  refreshEvents: () => Promise<void>;
  refreshExplore: () => Promise<void>;
  syncNow: () => Promise<void>;
  reconcileNow: () => Promise<void>;
  retryBlocked: () => Promise<void>;
  getEventById: (id: string) => LocalEvent | undefined;
  createEvent: (input: EventFormInput) => Promise<LocalEvent>;
  updateEvent: (eventId: string, patch: Partial<EventFormInput>) => Promise<LocalEvent | null>;
  deleteEvent: (eventId: string) => Promise<LocalEvent | null>;
  restoreDeletedEvent: (event: LocalEvent) => Promise<void>;
  changeStatus: (eventId: string, estado: EventStatus) => Promise<LocalEvent | null>;
  setAttendance: (eventId: string, estado: AttendanceStatus | null) => Promise<void>;
  applyMutation: (mutation: EventMutation) => Promise<LocalEvent | null>;
  applyRealtimeEnvelope: (envelope: RealtimeEnvelope) => Promise<void>;
}

const EventsContext = createContext<EventsContextValue | undefined>(undefined);

function sortByStartDate(list: LocalEvent[]): LocalEvent[] {
  return [...list].sort(
    (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
  );
}

export const EventsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { preferences } = usePreferences();
  const [events, setEvents] = useState<LocalEvent[]>([]);
  const [exploreEvents, setExploreEvents] = useState<LocalEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [online, setOnlineState] = useState<boolean>(isOnline());
  const [syncing, setSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [blockedCount, setBlockedCount] = useState(0);
  const [lastSyncedCount, setLastSyncedCount] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const eventsRef = useRef<LocalEvent[]>([]);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSyncedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recentClientIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    eventsRef.current = events;
  }, [events]);

  useEffect(() => {
    if (!user) return;
    void rescheduleLocalReminders({
      events,
      preferences,
      plan: user.plan,
    });
  }, [user, events, preferences]);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const clearLastSyncedTimer = useCallback(() => {
    if (lastSyncedTimerRef.current) {
      clearTimeout(lastSyncedTimerRef.current);
      lastSyncedTimerRef.current = null;
    }
  }, []);

  const refreshQueueCounters = useCallback(async () => {
    if (!user) {
      setPendingCount(0);
      setBlockedCount(0);
      return;
    }
    try {
      const stats = await getQueueStats();
      setPendingCount(stats.pending);
      setBlockedCount(stats.blocked);
    } catch {
      // Sin sesión activa
    }
  }, [user]);

  const persistEvents = useCallback(
    async (next: LocalEvent[]) => {
      const sorted = sortByStartDate(next);
      eventsRef.current = sorted;
      setEvents(sorted);
      if (user) {
        await saveStoredEvents(sorted);
      }
    },
    [user]
  );

  const syncNow = useCallback(async () => {
    if (!user || !isOnline()) {
      await refreshQueueCounters();
      return;
    }
    clearRetryTimer();
    setSyncing(true);
    try {
      const res = await processQueue({
        onConflict: (msg) => setNotice(msg),
        onEventsUpdated: (updated) => {
          const sorted = sortByStartDate(updated);
          eventsRef.current = sorted;
          setEvents(sorted);
        },
      });
      await refreshQueueCounters();
      if (res.synced > 0) {
        clearLastSyncedTimer();
        setLastSyncedCount(res.synced);
        lastSyncedTimerRef.current = setTimeout(() => {
          setLastSyncedCount(0);
          lastSyncedTimerRef.current = null;
        }, 5000);
      }
      if (res.conflictMessage) {
        setNotice(res.conflictMessage);
      }
      if (res.stoppedByRetryableError && res.nextRetryMs !== null && isOnline()) {
        retryTimerRef.current = setTimeout(() => {
          void syncNow();
        }, res.nextRetryMs);
      }
    } finally {
      setSyncing(false);
    }
  }, [user, clearRetryTimer, clearLastSyncedTimer, refreshQueueCounters]);

  const reconcileNow = useCallback(async () => {
    if (!user || !isOnline()) return;
    try {
      const result = await reconcileWithServer((updated) => {
        const sorted = sortByStartDate(updated);
        eventsRef.current = sorted;
        setEvents(sorted);
      });
      if (result && result.discardedConflicts > 0) {
        setNotice(EVENT_MESSAGES.conflictResolved);
      }
      await refreshQueueCounters();
    } catch {
      // Mantener caché si falla la red
    }
  }, [user, refreshQueueCounters]);

  const refreshEvents = useCallback(async () => {
    if (!user) return;
    setRefreshing(true);
    try {
      await syncNow();
      if (!isOnline()) {
        const cached = await loadStoredEvents();
        await persistEvents(cached);
        return;
      }

      const [mine, attending] = await Promise.all([
        fetchEventsApi({ ambito: 'mios', limit: 50 }),
        fetchEventsApi({ ambito: 'asistire', limit: 50 }),
      ]);

      const pendingLocals = eventsRef.current.filter((e) => e.pendingSync);
      const pendingRemoteIds = new Set(
        pendingLocals.map((e) => e.remoteId).filter((id): id is number => typeof id === 'number')
      );

      const byKey = new Map<string, LocalEvent>();
      for (const remote of [...mine.items, ...attending.items]) {
        if (pendingRemoteIds.has(remote.id)) continue;
        const existingLocal = eventsRef.current.find((e) => e.remoteId === remote.id);
        const mapped = fromRemoteEvent(remote, existingLocal?.id);
        byKey.set(`r:${remote.id}`, mapped);
      }
      for (const pending of pendingLocals) {
        const key = pending.remoteId ? `r:${pending.remoteId}` : `l:${pending.id}`;
        byKey.set(key, pending);
      }

      await persistEvents(Array.from(byKey.values()));
      await saveSyncCursor(new Date().toISOString());
    } catch {
      // Conservar datos locales si falla la red
    } finally {
      setRefreshing(false);
    }
  }, [user, syncNow, persistEvents]);

  const refreshExplore = useCallback(async () => {
    if (!user) return;
    const cached = await loadExploreCache();
    if (cached.length > 0) {
      setExploreEvents(cached);
    }

    if (!isOnline()) return;

    try {
      const res = await fetchEventsApi({ ambito: 'explorar', limit: 50 });
      const mapped = sortByStartDate(
        res.items.map((r) => {
          const existingLocal = eventsRef.current.find((e) => e.remoteId === r.id);
          return fromRemoteEvent(r, existingLocal?.id);
        })
      );
      setExploreEvents(mapped);
      await saveExploreCache(mapped);
    } catch {
      // Conservar caché
    }
  }, [user]);

  useEffect(() => {
    const unsub = subscribeOnline((isNowOnline) => {
      setOnlineState(isNowOnline);
      if (isNowOnline && user) {
        void (async () => {
          await syncNow();
          await reconcileNow();
        })();
      } else {
        clearRetryTimer();
      }
    });

    const appStateSub = AppState.addEventListener?.('change', (state) => {
      if (state === 'active' && user && isOnline()) {
        void (async () => {
          await syncNow();
          await reconcileNow();
        })();
      } else if (state !== 'active') {
        clearRetryTimer();
      }
    });

    return () => {
      unsub();
      appStateSub?.remove?.();
      clearRetryTimer();
      clearLastSyncedTimer();
    };
  }, [user, syncNow, reconcileNow, clearRetryTimer, clearLastSyncedTimer]);

  useEffect(() => {
    if (!user) {
      clearRetryTimer();
      clearLastSyncedTimer();
      setEvents([]);
      setExploreEvents([]);
      setPendingCount(0);
      setBlockedCount(0);
      setLastSyncedCount(0);
      eventsRef.current = [];
      return;
    }

    let active = true;
    setLoading(true);
    (async () => {
      try {
        const [localEvents, localExplore] = await Promise.all([
          loadStoredEvents(),
          loadExploreCache(),
        ]);
        if (!active) return;
        const sorted = sortByStartDate(localEvents);
        eventsRef.current = sorted;
        setEvents(sorted);
        setExploreEvents(sortByStartDate(localExplore));
        await refreshQueueCounters();
      } finally {
        if (active) setLoading(false);
      }
      if (active && isOnline()) {
        await Promise.all([refreshEvents(), refreshExplore()]);
      }
    })();

    return () => {
      active = false;
    };
  }, [user, clearRetryTimer, clearLastSyncedTimer, refreshEvents, refreshExplore, refreshQueueCounters]);

  // Punto único de mutación: local primero + cola offline
  const applyMutation = useCallback(
    async (mutation: EventMutation): Promise<LocalEvent | null> => {
      if (!user) return null;

      if (mutation.type === 'create') {
        recentClientIdsRef.current.add(mutation.payload.clientId);
        const localWithPending: LocalEvent = { ...mutation.localEvent, pendingSync: true };
        await persistEvents([...eventsRef.current, localWithPending]);
        await enqueueOperation({
          type: 'create',
          eventId: localWithPending.id,
          payload: mutation.payload as unknown as Record<string, unknown>,
        });
        await refreshQueueCounters();

        if (!isOnline()) {
          setNotice(EVENT_MESSAGES.savedOffline);
          return localWithPending;
        }
        await syncNow();
        setNotice(EVENT_MESSAGES.saved);
        return eventsRef.current.find((e) => e.id === localWithPending.id) ?? localWithPending;
      }

      if (mutation.type === 'update') {
        const target = eventsRef.current.find((ev) => ev.id === mutation.eventId);
        if (!target) return null;

        const updatedLocal: LocalEvent = {
          ...target,
          ...mutation.patch,
          updatedAt: new Date().toISOString(),
          pendingSync: true,
        };
        await persistEvents(
          eventsRef.current.map((ev) => (ev.id === target.id ? updatedLocal : ev))
        );
        const touchedFields = Object.keys(mutation.patch) as EditableEventField[];
        await enqueueOperation({
          type: 'update',
          eventId: target.id,
          remoteId: target.remoteId,
          payload: mutation.patch as Record<string, unknown>,
          touchedFields,
          baseVersion: mutation.baseVersion,
        });
        await refreshQueueCounters();

        if (!isOnline()) {
          setNotice(EVENT_MESSAGES.savedOffline);
          return updatedLocal;
        }
        await syncNow();
        return eventsRef.current.find((ev) => ev.id === target.id) ?? updatedLocal;
      }

      if (mutation.type === 'delete') {
        const target = eventsRef.current.find((ev) => ev.id === mutation.eventId);
        if (!target) return null;

        await persistEvents(eventsRef.current.filter((ev) => ev.id !== target.id));
        setExploreEvents((prev) => {
          const next = prev.filter(
            (ev) => ev.id !== target.id && (!target.remoteId || ev.remoteId !== target.remoteId)
          );
          void saveExploreCache(next);
          return next;
        });
        await enqueueOperation({
          type: 'delete',
          eventId: target.id,
          remoteId: target.remoteId,
          payload: {},
        });
        await refreshQueueCounters();

        if (isOnline()) {
          await syncNow();
        }
        setNotice(EVENT_MESSAGES.deleted);
        return target;
      }

      if (mutation.type === 'status') {
        const target = eventsRef.current.find((ev) => ev.id === mutation.eventId);
        if (!target) return null;

        const updatedLocal: LocalEvent = {
          ...target,
          estado: mutation.estado,
          updatedAt: new Date().toISOString(),
          pendingSync: true,
        };
        await persistEvents(
          eventsRef.current.map((ev) => (ev.id === target.id ? updatedLocal : ev))
        );
        await enqueueOperation({
          type: 'status',
          eventId: target.id,
          remoteId: target.remoteId,
          payload: { estado: mutation.estado },
        });
        await refreshQueueCounters();

        if (isOnline()) {
          await syncNow();
        }
        setNotice(EVENT_MESSAGES.statusChanged(EVENT_MESSAGES.statusLabels[mutation.estado]));
        return eventsRef.current.find((ev) => ev.id === target.id) ?? updatedLocal;
      }

      if (mutation.type === 'attendance') {
        const target =
          eventsRef.current.find((ev) => ev.id === mutation.eventId) ??
          exploreEvents.find((ev) => ev.id === mutation.eventId);
        if (!target) return null;

        const prevWasConfirmed = target.miAsistencia === 'asistire';
        const nextIsConfirmed = mutation.estado === 'asistire';
        const delta = (nextIsConfirmed ? 1 : 0) - (prevWasConfirmed ? 1 : 0);
        const optimisticCount = Math.max(0, target.asistentesConfirmados + delta);

        const updatedTarget: LocalEvent = {
          ...target,
          miAsistencia: mutation.estado,
          asistentesConfirmados: optimisticCount,
          pendingSync: true,
        };

        const existsInMine = eventsRef.current.some((ev) => ev.id === target.id);
        if (existsInMine) {
          await persistEvents(
            eventsRef.current.map((ev) => (ev.id === target.id ? updatedTarget : ev))
          );
        } else if (mutation.estado === 'asistire' || mutation.estado === 'quizas') {
          await persistEvents([...eventsRef.current, updatedTarget]);
        }

        setExploreEvents((prev) => {
          const next = prev.map((ev) => (ev.id === target.id ? updatedTarget : ev));
          void saveExploreCache(next);
          return next;
        });

        await enqueueOperation({
          type: 'attendance',
          eventId: target.id,
          remoteId: target.remoteId,
          payload: { estado: mutation.estado },
        });
        await refreshQueueCounters();

        if (isOnline()) {
          await syncNow();
        }
        setNotice(
          mutation.estado === 'asistire'
            ? EVENT_MESSAGES.rsvpConfirmed
            : mutation.estado === 'quizas'
              ? EVENT_MESSAGES.rsvpMaybe
              : mutation.estado === 'no_asistire'
                ? EVENT_MESSAGES.rsvpDeclined
                : EVENT_MESSAGES.rsvpRemoved
        );
        return updatedTarget;
      }

      return null;
    },
    [user, exploreEvents, persistEvents, refreshQueueCounters, syncNow]
  );

  const retryBlocked = useCallback(async () => {
    await unblockBlockedOperations();
    await refreshQueueCounters();
    await syncNow();
  }, [refreshQueueCounters, syncNow]);

  const applyRealtimeEnvelope = useCallback(
    async (envelope: RealtimeEnvelope) => {
      const data = envelope.data as { event?: RemoteEvent; actorId?: number } | undefined;
      const remoteEvent = data?.event;
      if (!remoteEvent) return;

      const existing = eventsRef.current.find(
        (e) =>
          e.remoteId === remoteEvent.id ||
          (remoteEvent.clientId && e.clientId === remoteEvent.clientId)
      );

      // Ignorar eco del propio dispositivo si ya tiene la misma versión o clientId recién creado
      if (
        envelope.type === 'event.created' &&
        remoteEvent.clientId &&
        recentClientIdsRef.current.has(remoteEvent.clientId)
      ) {
        recentClientIdsRef.current.delete(remoteEvent.clientId);
        if (existing && existing.remoteId === remoteEvent.id) {
          return;
        }
      }

      if (envelope.type === 'event.deleted') {
        if (!existing) return;
        await persistEvents(eventsRef.current.filter((e) => e.id !== existing.id));
        setNotice(SYNC_MESSAGES.remoteDeleted);
        return;
      }

      if (existing && existing.version >= remoteEvent.version && !existing.pendingSync && envelope.type !== 'attendance.updated') {
        return;
      }

      const mapped = fromRemoteEvent(remoteEvent, existing?.id);
      const nextList = existing
        ? eventsRef.current.map((e) => (e.id === existing.id ? mapped : e))
        : [...eventsRef.current, mapped];

      await persistEvents(nextList);

      if (envelope.type === 'event.created') {
        setNotice(SYNC_MESSAGES.remoteCreated);
      } else {
        setNotice(SYNC_MESSAGES.remoteUpdated);
      }
    },
    [persistEvents]
  );

  const createEvent = useCallback(
    async (input: EventFormInput): Promise<LocalEvent> => {
      if (!user) {
        throw new Error('Debes iniciar sesión para crear eventos.');
      }
      const clientId = generateUuidV4();
      const nowIso = new Date().toISOString();
      const localEvent: LocalEvent = {
        id: `local-${clientId}`,
        clientId,
        ownerId: user.id,
        ...input,
        estado: 'borrador',
        provider: null,
        externalId: null,
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
        miAsistencia: null,
        asistentesConfirmados: 0,
        pendingSync: true,
      };
      const result = await applyMutation({
        type: 'create',
        localEvent,
        payload: { ...input, clientId },
      });
      return result ?? localEvent;
    },
    [user, applyMutation]
  );

  const updateEvent = useCallback(
    async (eventId: string, patch: Partial<EventFormInput>) => {
      const target = eventsRef.current.find((ev) => ev.id === eventId);
      if (!target) return null;
      return applyMutation({
        type: 'update',
        eventId,
        remoteId: target.remoteId,
        patch,
        baseVersion: target.version,
      });
    },
    [applyMutation]
  );

  const deleteEvent = useCallback(
    async (eventId: string) => {
      const target = eventsRef.current.find((ev) => ev.id === eventId);
      if (!target) return null;
      return applyMutation({
        type: 'delete',
        eventId,
        remoteId: target.remoteId,
      });
    },
    [applyMutation]
  );

  const restoreDeletedEvent = useCallback(
    async (event: LocalEvent) => {
      await createEvent({
        titulo: event.titulo,
        descripcion: event.descripcion,
        categoria: event.categoria,
        etiquetas: event.etiquetas,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        zonaHoraria: event.zonaHoraria,
        lugar: event.lugar,
        latitude: event.latitude,
        longitude: event.longitude,
        visibilidad: event.visibilidad,
        cupo: event.cupo,
      });
    },
    [createEvent]
  );

  const changeStatus = useCallback(
    async (eventId: string, estado: EventStatus) => {
      const target = eventsRef.current.find((ev) => ev.id === eventId);
      if (!target) return null;
      return applyMutation({
        type: 'status',
        eventId,
        remoteId: target.remoteId,
        estado,
      });
    },
    [applyMutation]
  );

  const setAttendance = useCallback(
    async (eventId: string, estado: AttendanceStatus | null) => {
      const target =
        eventsRef.current.find((ev) => ev.id === eventId) ??
        exploreEvents.find((ev) => ev.id === eventId);
      await applyMutation({
        type: 'attendance',
        eventId,
        remoteId: target?.remoteId,
        estado,
      });
    },
    [exploreEvents, applyMutation]
  );

  const getEventById = useCallback(
    (id: string) =>
      events.find((ev) => ev.id === id || (ev.remoteId && `remote-${ev.remoteId}` === id)) ??
      exploreEvents.find((ev) => ev.id === id || (ev.remoteId && `remote-${ev.remoteId}` === id)),
    [events, exploreEvents]
  );

  const clearNotice = useCallback(() => setNotice(null), []);

  const value = useMemo<EventsContextValue>(
    () => ({
      events,
      exploreEvents,
      loading,
      refreshing,
      online,
      syncing,
      pendingCount,
      blockedCount,
      lastSyncedCount,
      notice,
      clearNotice,
      refreshEvents,
      refreshExplore,
      syncNow,
      reconcileNow,
      retryBlocked,
      getEventById,
      createEvent,
      updateEvent,
      deleteEvent,
      restoreDeletedEvent,
      changeStatus,
      setAttendance,
      applyMutation,
      applyRealtimeEnvelope,
    }),
    [
      events,
      exploreEvents,
      loading,
      refreshing,
      online,
      syncing,
      pendingCount,
      blockedCount,
      lastSyncedCount,
      notice,
      clearNotice,
      refreshEvents,
      refreshExplore,
      syncNow,
      reconcileNow,
      retryBlocked,
      getEventById,
      createEvent,
      updateEvent,
      deleteEvent,
      restoreDeletedEvent,
      changeStatus,
      setAttendance,
      applyMutation,
      applyRealtimeEnvelope,
    ]
  );

  return <EventsContext.Provider value={value}>{children}</EventsContext.Provider>;
};

export function useEvents(): EventsContextValue {
  const ctx = useContext(EventsContext);
  if (!ctx) {
    throw new Error('useEvents debe usarse dentro de EventsProvider.');
  }
  return ctx;
}
