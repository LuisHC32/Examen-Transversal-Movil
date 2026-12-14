import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AttendanceStatus,
  EVENT_CATEGORIES,
  EVENT_STATUSES,
  EventCategory,
  EventStatus,
  EventVisibility,
  LocalEvent,
  RemoteEvent,
} from '../types/Event';
import { storageKey } from './session';

const VALID_CATEGORIES = new Set<string>(EVENT_CATEGORIES);
const VALID_STATUSES = new Set<string>(EVENT_STATUSES);
const VALID_VISIBILITIES = new Set<string>(['privado', 'publico']);
const VALID_ATTENDANCE = new Set<string>(['asistire', 'quizas', 'no_asistire']);

export function generateUuidV4(): string {
  const bytes = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function fromRemoteEvent(remote: RemoteEvent, existingLocalId?: string): LocalEvent {
  return {
    id: existingLocalId ?? `remote-${remote.id}`,
    remoteId: remote.id,
    clientId: remote.clientId,
    ownerId: remote.ownerId,
    titulo: remote.titulo,
    descripcion: remote.descripcion,
    categoria: remote.categoria,
    etiquetas: Array.isArray(remote.etiquetas) ? remote.etiquetas : [],
    startsAt: remote.startsAt,
    endsAt: remote.endsAt,
    zonaHoraria: remote.zonaHoraria || 'America/Santiago',
    lugar: remote.lugar ?? null,
    latitude: remote.latitude ?? null,
    longitude: remote.longitude ?? null,
    estado: remote.estado,
    visibilidad: remote.visibilidad,
    cupo: remote.cupo ?? null,
    provider: remote.provider ?? null,
    externalId: remote.externalId ?? null,
    version: remote.version ?? 1,
    createdAt: remote.createdAt,
    updatedAt: remote.updatedAt,
    miAsistencia: remote.miAsistencia ?? null,
    asistentesConfirmados: remote.asistentesConfirmados ?? 0,
    pendingSync: false,
  };
}

export function validateStoredEvent(raw: unknown): LocalEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.id !== 'string' || obj.id.trim().length === 0) return null;
  if (typeof obj.titulo !== 'string' || obj.titulo.trim().length === 0) return null;
  if (typeof obj.ownerId !== 'number' || !Number.isInteger(obj.ownerId)) return null;
  if (typeof obj.startsAt !== 'string' || Number.isNaN(new Date(obj.startsAt).getTime())) return null;
  if (typeof obj.endsAt !== 'string' || Number.isNaN(new Date(obj.endsAt).getTime())) return null;
  if (typeof obj.estado !== 'string' || !VALID_STATUSES.has(obj.estado)) return null;

  const categoria: EventCategory =
    typeof obj.categoria === 'string' && VALID_CATEGORIES.has(obj.categoria)
      ? (obj.categoria as EventCategory)
      : 'general';

  const visibilidad: EventVisibility =
    typeof obj.visibilidad === 'string' && VALID_VISIBILITIES.has(obj.visibilidad)
      ? (obj.visibilidad as EventVisibility)
      : 'privado';

  const miAsistencia: AttendanceStatus | null =
    typeof obj.miAsistencia === 'string' && VALID_ATTENDANCE.has(obj.miAsistencia)
      ? (obj.miAsistencia as AttendanceStatus)
      : null;

  const etiquetas = Array.isArray(obj.etiquetas)
    ? obj.etiquetas.filter((t): t is string => typeof t === 'string')
    : [];

  return {
    id: obj.id,
    remoteId: typeof obj.remoteId === 'number' ? obj.remoteId : undefined,
    clientId: typeof obj.clientId === 'string' ? obj.clientId : null,
    ownerId: obj.ownerId,
    titulo: obj.titulo,
    descripcion: typeof obj.descripcion === 'string' ? obj.descripcion : '',
    categoria,
    etiquetas,
    startsAt: obj.startsAt,
    endsAt: obj.endsAt,
    zonaHoraria: typeof obj.zonaHoraria === 'string' ? obj.zonaHoraria : 'America/Santiago',
    lugar: typeof obj.lugar === 'string' ? obj.lugar : null,
    latitude: typeof obj.latitude === 'number' ? obj.latitude : null,
    longitude: typeof obj.longitude === 'number' ? obj.longitude : null,
    estado: obj.estado as EventStatus,
    visibilidad,
    cupo: typeof obj.cupo === 'number' ? obj.cupo : null,
    provider:
      obj.provider === 'google' || obj.provider === 'outlook' || obj.provider === 'ics'
        ? obj.provider
        : null,
    externalId: typeof obj.externalId === 'string' ? obj.externalId : null,
    version: typeof obj.version === 'number' && obj.version >= 1 ? obj.version : 1,
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : obj.startsAt,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : obj.startsAt,
    miAsistencia,
    asistentesConfirmados:
      typeof obj.asistentesConfirmados === 'number' ? obj.asistentesConfirmados : 0,
    pendingSync: Boolean(obj.pendingSync),
  };
}

export async function loadStoredEvents(): Promise<LocalEvent[]> {
  const key = storageKey('events');
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return [];

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const valid: LocalEvent[] = [];
    for (const item of parsed) {
      const checked = validateStoredEvent(item);
      if (checked) valid.push(checked);
    }
    return valid;
  } catch {
    return [];
  }
}

export async function saveStoredEvents(events: LocalEvent[]): Promise<void> {
  const key = storageKey('events');
  await AsyncStorage.setItem(key, JSON.stringify(events));
}

export async function loadExploreCache(): Promise<LocalEvent[]> {
  const key = storageKey('explore');
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(validateStoredEvent)
      .filter((e): e is LocalEvent => e !== null);
  } catch {
    return [];
  }
}

export async function saveExploreCache(events: LocalEvent[]): Promise<void> {
  const key = storageKey('explore');
  await AsyncStorage.setItem(key, JSON.stringify(events));
}
