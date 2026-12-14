import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { EVENT_MESSAGES } from '../constants/messages';
import {
  changeEventStatusApi,
  createEventApi,
  deleteAttendanceApi,
  deleteEventApi,
  fetchEventsApi,
  upsertAttendanceApi,
  updateEventApi,
} from '../services/eventsApi';
import { isOnline } from '../services/network';
import {
  fromRemoteEvent,
  generateUuidV4,
  loadExploreCache,
  loadStoredEvents,
  saveExploreCache,
  saveStoredEvents,
} from '../services/storage';
import type {
  AttendanceStatus,
  EventFormInput,
  EventMutation,
  EventStatus,
  LocalEvent,
} from '../types/Event';
import { useAuth } from './AuthContext';

export interface EventsContextValue {
  events: LocalEvent[];
  exploreEvents: LocalEvent[];
  loading: boolean;
  refreshing: boolean;
  notice: string | null;
  clearNotice: () => void;
  refreshEvents: () => Promise<void>;
  refreshExplore: () => Promise<void>;
  getEventById: (id: string) => LocalEvent | undefined;
  createEvent: (input: EventFormInput) => Promise<LocalEvent>;
  updateEvent: (eventId: string, patch: Partial<EventFormInput>) => Promise<LocalEvent | null>;
  deleteEvent: (eventId: string) => Promise<LocalEvent | null>;
  restoreDeletedEvent: (event: LocalEvent) => Promise<void>;
  changeStatus: (eventId: string, estado: EventStatus) => Promise<LocalEvent | null>;
  setAttendance: (eventId: string, estado: AttendanceStatus | null) => Promise<void>;
  applyMutation: (mutation: EventMutation) => Promise<LocalEvent | null>;
}

const EventsContext = createContext<EventsContextValue | undefined>(undefined);

function sortByStartDate(list: LocalEvent[]): LocalEvent[] {
  return [...list].sort(
    (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
  );
}

function mergeDistinctByRemoteOrId(lists: LocalEvent[][]): LocalEvent[] {
  const byKey = new Map<string, LocalEvent>();
  for (const list of lists) {
    for (const ev of list) {
      const key = ev.remoteId ? `r:${ev.remoteId}` : `l:${ev.id}`;
      byKey.set(key, ev);
    }
  }
  return sortByStartDate(Array.from(byKey.values()));
}

export const EventsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [events, setEvents] = useState<LocalEvent[]>([]);
  const [exploreEvents, setExploreEvents] = useState<LocalEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const eventsRef = useRef<LocalEvent[]>([]);

  useEffect(() => {
    eventsRef.current = events;
  }, [events]);

  const persistEvents = useCallback(async (next: LocalEvent[]) => {
    const sorted = sortByStartDate(next);
    eventsRef.current = sorted;
    setEvents(sorted);
    if (user) {
      await saveStoredEvents(sorted);
    }
  }, [user]);

  const refreshEvents = useCallback(async () => {
    if (!user) return;
    setRefreshing(true);
    try {
      const cached = await loadStoredEvents();
      if (cached.length > 0 && eventsRef.current.length === 0) {
        eventsRef.current = sortByStartDate(cached);
        setEvents(eventsRef.current);
      }

      if (!isOnline()) {
        return;
      }

      const [mine, attending] = await Promise.all([
        fetchEventsApi({ ambito: 'mios', limit: 50 }),
        fetchEventsApi({ ambito: 'asistire', limit: 50 }),
      ]);

      const remoteEvents = [
        ...mine.items.map((r) => fromRemoteEvent(r)),
        ...attending.items.map((r) => fromRemoteEvent(r)),
      ];

      const merged = mergeDistinctByRemoteOrId([remoteEvents]);
      await persistEvents(merged);
    } catch {
      // Conservar datos locales si falla la red
    } finally {
      setRefreshing(false);
    }
  }, [user, persistEvents]);

  const refreshExplore = useCallback(async () => {
    if (!user) return;
    const cached = await loadExploreCache();
    if (cached.length > 0) {
      setExploreEvents(cached);
    }

    if (!isOnline()) {
      return;
    }

    try {
      const res = await fetchEventsApi({ ambito: 'explorar', limit: 50 });
      const mapped = sortByStartDate(res.items.map((r) => fromRemoteEvent(r)));
      setExploreEvents(mapped);
      await saveExploreCache(mapped);
    } catch {
      // Mantener caché si falla la red
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setEvents([]);
      setExploreEvents([]);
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
      } finally {
        if (active) setLoading(false);
      }
      if (active) {
        await Promise.all([refreshEvents(), refreshExplore()]);
      }
    })();

    return () => {
      active = false;
    };
  }, [user, refreshEvents, refreshExplore]);

  // Punto único de mutación (en Fase 3 se cambia aquí por local primero + cola offline)
  const applyMutation = useCallback(
    async (mutation: EventMutation): Promise<LocalEvent | null> => {
      if (mutation.type === 'create') {
        const optimistic = [...eventsRef.current, mutation.localEvent];
        await persistEvents(optimistic);

        const remote = await createEventApi(mutation.payload);
        const synced = fromRemoteEvent(remote, mutation.localEvent.id);
        const replaced = eventsRef.current.map((ev) =>
          ev.id === mutation.localEvent.id ? synced : ev
        );
        await persistEvents(replaced);
        setNotice(EVENT_MESSAGES.saved);
        return synced;
      }

      if (mutation.type === 'update') {
        const previous = eventsRef.current;
        const target = previous.find((ev) => ev.id === mutation.eventId);
        if (!target || !target.remoteId) return null;

        const optimistic = previous.map((ev) =>
          ev.id === mutation.eventId
            ? { ...ev, ...mutation.patch, updatedAt: new Date().toISOString() }
            : ev
        );
        await persistEvents(optimistic);

        try {
          const remote = await updateEventApi(target.remoteId, {
            ...mutation.patch,
            baseVersion: mutation.baseVersion,
          });
          const synced = fromRemoteEvent(remote, target.id);
          await persistEvents(
            eventsRef.current.map((ev) => (ev.id === target.id ? synced : ev))
          );
          setNotice(EVENT_MESSAGES.saved);
          return synced;
        } catch (err) {
          await persistEvents(previous);
          throw err;
        }
      }

      if (mutation.type === 'delete') {
        const previous = eventsRef.current;
        const target = previous.find((ev) => ev.id === mutation.eventId);
        if (!target) return null;

        await persistEvents(previous.filter((ev) => ev.id !== mutation.eventId));

        if (target.remoteId) {
          try {
            await deleteEventApi(target.remoteId);
          } catch (err) {
            await persistEvents(previous);
            throw err;
          }
        }
        setNotice(EVENT_MESSAGES.deleted);
        return target;
      }

      if (mutation.type === 'status') {
        const previous = eventsRef.current;
        const target = previous.find((ev) => ev.id === mutation.eventId);
        if (!target || !target.remoteId) return null;

        const remote = await changeEventStatusApi(target.remoteId, mutation.estado);
        const synced = fromRemoteEvent(remote, target.id);
        await persistEvents(
          eventsRef.current.map((ev) => (ev.id === target.id ? synced : ev))
        );
        setNotice(EVENT_MESSAGES.statusChanged(EVENT_MESSAGES.statusLabels[mutation.estado]));
        return synced;
      }

      if (mutation.type === 'attendance') {
        const target =
          eventsRef.current.find((ev) => ev.id === mutation.eventId) ??
          exploreEvents.find((ev) => ev.id === mutation.eventId);
        const remoteId = mutation.remoteId ?? target?.remoteId;
        if (!remoteId) return null;

        let confirmedCount = target?.asistentesConfirmados ?? 0;
        if (mutation.estado === null) {
          await deleteAttendanceApi(remoteId);
          if (target?.miAsistencia === 'asistire') {
            confirmedCount = Math.max(0, confirmedCount - 1);
          }
          setNotice(EVENT_MESSAGES.rsvpRemoved);
        } else {
          const res = await upsertAttendanceApi(remoteId, mutation.estado);
          confirmedCount = res.asistentesConfirmados;
          setNotice(
            mutation.estado === 'asistire'
              ? EVENT_MESSAGES.rsvpConfirmed
              : mutation.estado === 'quizas'
                ? EVENT_MESSAGES.rsvpMaybe
                : EVENT_MESSAGES.rsvpDeclined
          );
        }

        const updateList = (list: LocalEvent[]) =>
          list.map((ev) =>
            ev.remoteId === remoteId || ev.id === mutation.eventId
              ? {
                  ...ev,
                  miAsistencia: mutation.estado,
                  asistentesConfirmados: confirmedCount,
                }
              : ev
          );

        const existsInMine = eventsRef.current.some(
          (ev) => ev.remoteId === remoteId || ev.id === mutation.eventId
        );
        if (existsInMine) {
          await persistEvents(updateList(eventsRef.current));
        } else if (target && (mutation.estado === 'asistire' || mutation.estado === 'quizas')) {
          await persistEvents([
            ...eventsRef.current,
            {
              ...target,
              miAsistencia: mutation.estado,
              asistentesConfirmados: confirmedCount,
            },
          ]);
        }

        setExploreEvents((prev) => {
          const next = updateList(prev);
          void saveExploreCache(next);
          return next;
        });

        return (
          eventsRef.current.find((ev) => ev.remoteId === remoteId || ev.id === mutation.eventId) ??
          null
        );
      }

      return null;
    },
    [exploreEvents, persistEvents]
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
      notice,
      clearNotice,
      refreshEvents,
      refreshExplore,
      getEventById,
      createEvent,
      updateEvent,
      deleteEvent,
      restoreDeletedEvent,
      changeStatus,
      setAttendance,
      applyMutation,
    }),
    [
      events,
      exploreEvents,
      loading,
      refreshing,
      notice,
      clearNotice,
      refreshEvents,
      refreshExplore,
      getEventById,
      createEvent,
      updateEvent,
      deleteEvent,
      restoreDeletedEvent,
      changeStatus,
      setAttendance,
      applyMutation,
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
