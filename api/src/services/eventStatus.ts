export type EventStatus = 'borrador' | 'publicado' | 'en_curso' | 'cancelado' | 'finalizado';

export const ALL_EVENT_STATUSES: readonly EventStatus[] = [
  'borrador',
  'publicado',
  'en_curso',
  'cancelado',
  'finalizado',
];

const TRANSITION_MATRIX: Record<EventStatus, readonly EventStatus[]> = {
  borrador: ['publicado', 'cancelado'],
  publicado: ['borrador', 'en_curso', 'cancelado', 'finalizado'],
  en_curso: ['cancelado', 'finalizado'],
  cancelado: [],
  finalizado: [],
};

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
