export type CalendarProviderName = 'google' | 'outlook';
export type CalendarMode = 'real' | 'sandbox';

export interface ExternalEvent {
  externalId: string;
  titulo: string;
  descripcion: string;
  lugar: string | null;
  startsAt: string;
  endsAt: string;
  etag?: string;
}

export interface ExternalEventInput {
  titulo: string;
  descripcion: string;
  lugar: string | null;
  startsAt: string;
  endsAt: string;
  zonaHoraria: string;
}

export interface ProviderTokens {
  accessToken: string;
  refreshToken?: string | null;
  expiresAt: Date | null;
  cuenta?: string | null;
}

export interface ConnectionContext {
  userId: number;
  provider: CalendarProviderName;
  modo: CalendarMode;
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: Date | null;
}

export class ProviderHttpError extends Error {
  readonly status: number;
  readonly retryAfterMs?: number;

  constructor(status: number, message: string, retryAfterMs?: number) {
    super(message);
    this.name = 'ProviderHttpError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

export interface CalendarProvider {
  readonly nombre: CalendarProviderName;
  readonly modo: CalendarMode;
  getAuthUrl(state: string): string | null;
  exchangeCode(code: string): Promise<ProviderTokens>;
  refreshTokens?(refreshToken: string): Promise<ProviderTokens>;
  listEvents(conn: ConnectionContext, desde: Date, hasta: Date): Promise<ExternalEvent[]>;
  createEvent(conn: ConnectionContext, e: ExternalEventInput): Promise<ExternalEvent>;
  updateEvent(
    conn: ConnectionContext,
    externalId: string,
    e: ExternalEventInput
  ): Promise<ExternalEvent>;
  deleteEvent(conn: ConnectionContext, externalId: string): Promise<void>;
}
