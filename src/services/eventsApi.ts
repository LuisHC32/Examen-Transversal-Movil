import { apiFetch } from './api';
import type {
  AttendanceStatus,
  AttendeeItem,
  EventCategory,
  EventFormInput,
  EventStatus,
  RemoteEvent,
} from '../types/Event';

export interface ListEventsQuery {
  ambito?: 'mios' | 'asistire' | 'explorar';
  estado?: EventStatus;
  categoria?: EventCategory;
  etiqueta?: string;
  q?: string;
  desde?: string;
  hasta?: string;
  page?: number;
  limit?: number;
}

export interface ListEventsResponse {
  items: RemoteEvent[];
  total: number;
  page: number;
  limit: number;
}

export interface ChangesResponse {
  eventos: RemoteEvent[];
  eliminados: Array<{ id: number; updatedAt: string }>;
  asistencias: Array<{ eventId: number; estado: AttendanceStatus; updatedAt: string }>;
  ahora: string;
}

function buildQuery(params: ListEventsQuery): string {
  const sp = new URLSearchParams();
  if (params.ambito) sp.set('ambito', params.ambito);
  if (params.estado) sp.set('estado', params.estado);
  if (params.categoria) sp.set('categoria', params.categoria);
  if (params.etiqueta) sp.set('etiqueta', params.etiqueta);
  if (params.q) sp.set('q', params.q);
  if (params.desde) sp.set('desde', params.desde);
  if (params.hasta) sp.set('hasta', params.hasta);
  if (params.page) sp.set('page', String(params.page));
  if (params.limit) sp.set('limit', String(params.limit));
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export async function fetchEventsApi(query: ListEventsQuery = {}): Promise<ListEventsResponse> {
  return apiFetch<ListEventsResponse>(`/events${buildQuery(query)}`);
}

export async function fetchEventByIdApi(remoteId: number): Promise<RemoteEvent> {
  const data = await apiFetch<{ event: RemoteEvent }>(`/events/${remoteId}`);
  return data.event;
}

export async function createEventApi(
  input: EventFormInput & { clientId?: string }
): Promise<RemoteEvent> {
  const data = await apiFetch<{ event: RemoteEvent }>('/events', {
    method: 'POST',
    body: input,
  });
  return data.event;
}

export async function updateEventApi(
  remoteId: number,
  patch: Partial<EventFormInput> & { baseVersion?: number }
): Promise<RemoteEvent> {
  const data = await apiFetch<{ event: RemoteEvent }>(`/events/${remoteId}`, {
    method: 'PATCH',
    body: patch,
  });
  return data.event;
}

export async function deleteEventApi(remoteId: number): Promise<void> {
  await apiFetch<void>(`/events/${remoteId}`, { method: 'DELETE' });
}

export async function changeEventStatusApi(
  remoteId: number,
  estado: EventStatus
): Promise<RemoteEvent> {
  const data = await apiFetch<{ event: RemoteEvent }>(`/events/${remoteId}/status`, {
    method: 'POST',
    body: { estado },
  });
  return data.event;
}

export async function upsertAttendanceApi(
  remoteId: number,
  estado: AttendanceStatus
): Promise<{
  attendance: { eventId: number; userId: number; estado: AttendanceStatus; updatedAt: string };
  asistentesConfirmados: number;
}> {
  return apiFetch(`/events/${remoteId}/attendance`, {
    method: 'PUT',
    body: { estado },
  });
}

export async function deleteAttendanceApi(remoteId: number): Promise<void> {
  await apiFetch<void>(`/events/${remoteId}/attendance`, { method: 'DELETE' });
}

export async function fetchAttendeesApi(remoteId: number): Promise<AttendeeItem[]> {
  const data = await apiFetch<{ asistentes: AttendeeItem[] }>(`/events/${remoteId}/attendees`);
  return data.asistentes;
}

export async function fetchChangesApi(since?: string): Promise<ChangesResponse> {
  const qs = since ? `?since=${encodeURIComponent(since)}` : '';
  return apiFetch<ChangesResponse>(`/events/changes${qs}`);
}
