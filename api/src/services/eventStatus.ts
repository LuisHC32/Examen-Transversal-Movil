export type EventStatus =
  | 'borrador'
  | 'publicado'
  | 'en_curso'
  | 'suspendido'
  | 'cancelado'
  | 'finalizado';

export const EN_CURSO_ANTICIPACION_MIN = 60;

export const ALL_EVENT_STATUSES: readonly EventStatus[] = [
  'borrador',
  'publicado',
  'en_curso',
  'suspendido',
  'cancelado',
  'finalizado',
];

const TRANSITION_MATRIX: Record<EventStatus, readonly EventStatus[]> = {
  borrador: ['publicado', 'cancelado'],
  publicado: ['borrador', 'en_curso', 'suspendido', 'cancelado', 'finalizado'],
  en_curso: ['suspendido', 'cancelado', 'finalizado'],
  suspendido: ['publicado', 'en_curso', 'cancelado'],
  cancelado: [],
  finalizado: [],
};

export const STATUS_LABELS: Record<EventStatus, string> = {
  borrador: 'Borrador',
  publicado: 'Publicado',
  en_curso: 'En curso',
  suspendido: 'Suspendido',
  cancelado: 'Cancelado',
  finalizado: 'Finalizado',
};

export function getEnCursoAnticipacionMin(): number {
  const raw = process.env.EN_CURSO_ANTICIPACION_MIN;
  if (raw !== undefined && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.floor(parsed);
    }
  }
  return EN_CURSO_ANTICIPACION_MIN;
}

export function isValidEventStatus(value: unknown): value is EventStatus {
  return typeof value === 'string' && (ALL_EVENT_STATUSES as readonly string[]).includes(value);
}

export function canTransition(desde: EventStatus, hacia: EventStatus): boolean {
  if (desde === hacia) return false;
  return TRANSITION_MATRIX[desde].includes(hacia);
}

export function getAllowedTransitions(desde: EventStatus): EventStatus[] {
  return [...TRANSITION_MATRIX[desde]];
}

export function isFinalStatus(estado: EventStatus): boolean {
  return estado === 'cancelado' || estado === 'finalizado';
}

export function getTimeTransitionBlockReason(
  hacia: EventStatus,
  startsAt: Date | string,
  now: Date = new Date(),
  anticipacionMin: number = getEnCursoAnticipacionMin()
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
