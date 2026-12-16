export type EventStatus =
  | 'borrador'
  | 'publicado'
  | 'en_curso'
  | 'suspendido'
  | 'cancelado'
  | 'finalizado';

export const EN_CURSO_ANTICIPACION_MIN = 60;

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
  'suspendido',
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
  publicado: ['borrador', 'en_curso', 'suspendido', 'cancelado', 'finalizado'],
  en_curso: ['suspendido', 'cancelado', 'finalizado'],
  suspendido: ['publicado', 'en_curso', 'cancelado'],
  cancelado: [],
  finalizado: [],
};

export function getAllowedTransitions(estado: EventStatus): EventStatus[] {
  return [...TRANSITION_MATRIX[estado]];
}

export function isFinalEventStatus(estado: EventStatus): boolean {
  return estado === 'cancelado' || estado === 'finalizado';
}

export function getTimeTransitionBlockReason(
  hacia: EventStatus,
  startsAt: Date | string,
  now: Date = new Date(),
  anticipacionMin: number = EN_CURSO_ANTICIPACION_MIN
): string | null {
  const startMs = typeof startsAt === 'string' ? new Date(startsAt).getTime() : startsAt.getTime();
  if (Number.isNaN(startMs)) return null;
  const nowMs = now.getTime();

  if (hacia === 'finalizado' && nowMs < startMs) {
    return 'Solo se puede finalizar un evento que ya comenzó.';
  }

  if (hacia === 'en_curso') {
    const earliestMs = startMs - anticipacionMin * 60 * 1000;
    if (nowMs < earliestMs) {
      return `Solo se puede pasar a «En curso» desde ${anticipacionMin} minutos antes del inicio.`;
    }
  }

  return null;
}
