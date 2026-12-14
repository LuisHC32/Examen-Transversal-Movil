export type EventStatus = 'borrador' | 'publicado' | 'en_curso' | 'cancelado' | 'finalizado';

export type EventCategory =
  | 'general'
  | 'musica'
  | 'deporte'
  | 'cultura'
  | 'negocios'
  | 'educacion'
  | 'comunidad'
  | 'otro';

export type EventVisibility = 'privado' | 'publico';
export type AttendanceStatus = 'asistire' | 'quizas' | 'no_asistire';

export const EVENT_CATEGORIES: readonly EventCategory[] = [
  'general',
  'musica',
  'deporte',
  'cultura',
  'negocios',
  'educacion',
  'comunidad',
  'otro',
];

export const EVENT_STATUSES: readonly EventStatus[] = [
  'borrador',
  'publicado',
  'en_curso',
  'cancelado',
  'finalizado',
];

export interface RemoteEvent {
  id: number;
  ownerId: number;
  clientId: string | null;
  titulo: string;
  descripcion: string;
  categoria: EventCategory;
  etiquetas: string[];
  startsAt: string;
  endsAt: string;
  zonaHoraria: string;
  lugar: string | null;
  latitude: number | null;
  longitude: number | null;
  estado: EventStatus;
  visibilidad: EventVisibility;
  cupo: number | null;
  provider: 'google' | 'outlook' | 'ics' | null;
  externalId: string | null;
  version: number;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  miAsistencia: AttendanceStatus | null;
  asistentesConfirmados: number;
}

export interface LocalEvent {
  id: string;
  remoteId?: number;
  clientId?: string | null;
  ownerId: number;
  titulo: string;
  descripcion: string;
  categoria: EventCategory;
  etiquetas: string[];
  startsAt: string;
  endsAt: string;
  zonaHoraria: string;
  lugar: string | null;
  latitude: number | null;
  longitude: number | null;
  estado: EventStatus;
  visibilidad: EventVisibility;
  cupo: number | null;
  provider: 'google' | 'outlook' | 'ics' | null;
  externalId: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  miAsistencia: AttendanceStatus | null;
  asistentesConfirmados: number;
  pendingSync: boolean;
}

export interface EventFormInput {
  titulo: string;
  descripcion: string;
  categoria: EventCategory;
  etiquetas: string[];
  startsAt: string;
  endsAt: string;
  zonaHoraria: string;
  lugar: string | null;
  latitude: number | null;
  longitude: number | null;
  visibilidad: EventVisibility;
  cupo: number | null;
}

export interface AttendeeItem {
  userId: number;
  nombre: string;
  email: string;
  estado: AttendanceStatus;
  updatedAt: string;
}

export type EventMutation =
  | { type: 'create'; localEvent: LocalEvent; payload: EventFormInput & { clientId: string } }
  | {
      type: 'update';
      eventId: string;
      remoteId?: number;
      patch: Partial<EventFormInput>;
      baseVersion: number;
    }
  | { type: 'delete'; eventId: string; remoteId?: number }
  | { type: 'status'; eventId: string; remoteId?: number; estado: EventStatus }
  | {
      type: 'attendance';
      eventId: string;
      remoteId?: number;
      estado: AttendanceStatus | null;
    };

const TRANSITION_MATRIX: Record<EventStatus, readonly EventStatus[]> = {
  borrador: ['publicado', 'cancelado'],
  publicado: ['borrador', 'en_curso', 'cancelado', 'finalizado'],
  en_curso: ['cancelado', 'finalizado'],
  cancelado: [],
  finalizado: [],
};

export function getAllowedTransitions(estado: EventStatus): EventStatus[] {
  return [...TRANSITION_MATRIX[estado]];
}

export function isFinalEventStatus(estado: EventStatus): boolean {
  return estado === 'cancelado' || estado === 'finalizado';
}
