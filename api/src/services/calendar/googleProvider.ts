import { parseRetryAfterHeader } from './retry';
import {
  CalendarProvider,
  ConnectionContext,
  ExternalEvent,
  ExternalEventInput,
  ProviderHttpError,
  ProviderTokens,
} from './types';

export interface GoogleProviderConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

interface GoogleEventPayload {
  id?: string;
  summary?: string;
  description?: string;
  location?: string;
  etag?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

function mapGoogleEvent(item: GoogleEventPayload): ExternalEvent | null {
  if (!item.id) return null;
  const startRaw = item.start?.dateTime || (item.start?.date ? `${item.start.date}T00:00:00.000Z` : null);
  const endRaw = item.end?.dateTime || (item.end?.date ? `${item.end.date}T23:59:00.000Z` : null);
  if (!startRaw || !endRaw) return null;
  return {
    externalId: item.id,
    titulo: (item.summary || 'Evento de Google Calendar').slice(0, 120),
    descripcion: (item.description || '').slice(0, 2000),
    lugar: item.location ? item.location.slice(0, 200) : null,
    startsAt: new Date(startRaw).toISOString(),
    endsAt: new Date(endRaw).toISOString(),
    etag: item.etag,
  };
}

export class GoogleCalendarProvider implements CalendarProvider {
  readonly nombre = 'google' as const;
  readonly modo = 'real' as const;

  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly redirectUri: string;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;

  constructor(config: GoogleProviderConfig) {
    this.clientId = config.clientId;
    this.clientSecret = config.clientSecret;
    this.redirectUri = config.redirectUri;
    this.fetchFn = config.fetchFn ?? fetch;
    this.timeoutMs = config.timeoutMs ?? 10000;
  }

  getAuthUrl(state: string): string {
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: GOOGLE_SCOPE,
      access_type: 'offline',
      prompt: 'consent',
      state,
    });
    return `${GOOGLE_AUTH_URL}?${params.toString()}`;
  }

  private async requestJson<T>(url: string, init: RequestInit): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(url, { ...init, signal: controller.signal });
      if (!res.ok) {
        const retryAfterMs = parseRetryAfterHeader(res.headers?.get?.('retry-after') ?? null);
        throw new ProviderHttpError(res.status, `Error de Google Calendar (${res.status})`, retryAfterMs);
      }
      if (res.status === 204) {
        return undefined as T;
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  async exchangeCode(code: string): Promise<ProviderTokens> {
    const body = new URLSearchParams({
      code,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      redirect_uri: this.redirectUri,
      grant_type: 'authorization_code',
    });

    const data = await this.requestJson<{
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    }>(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? null,
      expiresAt: data.expires_in ? new Date(Date.now() + data.expires_in * 1000) : null,
      cuenta: 'Google Calendar',
    };
  }

  async refreshTokens(refreshToken: string): Promise<ProviderTokens> {
    const body = new URLSearchParams({
      refresh_token: refreshToken,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      grant_type: 'refresh_token',
    });

    const data = await this.requestJson<{
      access_token: string;
      expires_in?: number;
    }>(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    return {
      accessToken: data.access_token,
      refreshToken,
      expiresAt: data.expires_in ? new Date(Date.now() + data.expires_in * 1000) : null,
    };
  }

  async listEvents(conn: ConnectionContext, desde: Date, hasta: Date): Promise<ExternalEvent[]> {
    const params = new URLSearchParams({
      timeMin: desde.toISOString(),
      timeMax: hasta.toISOString(),
      singleEvents: 'true',
      maxResults: '500',
    });

    const data = await this.requestJson<{ items?: GoogleEventPayload[] }>(
      `${GOOGLE_EVENTS_URL}?${params.toString()}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${conn.accessToken}` },
      }
    );

    const mapped: ExternalEvent[] = [];
    for (const item of data.items ?? []) {
      const ev = mapGoogleEvent(item);
      if (ev) mapped.push(ev);
    }
    return mapped;
  }

  async createEvent(conn: ConnectionContext, e: ExternalEventInput): Promise<ExternalEvent> {
    const data = await this.requestJson<GoogleEventPayload>(GOOGLE_EVENTS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${conn.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: e.titulo,
        description: e.descripcion,
        location: e.lugar ?? undefined,
        start: { dateTime: e.startsAt, timeZone: e.zonaHoraria },
        end: { dateTime: e.endsAt, timeZone: e.zonaHoraria },
      }),
    });

    const mapped = mapGoogleEvent(data);
    if (!mapped) {
      throw new ProviderHttpError(502, 'Respuesta incompleta de Google Calendar.');
    }
    return mapped;
  }

  async updateEvent(
    conn: ConnectionContext,
    externalId: string,
    e: ExternalEventInput
  ): Promise<ExternalEvent> {
    const data = await this.requestJson<GoogleEventPayload>(
      `${GOOGLE_EVENTS_URL}/${encodeURIComponent(externalId)}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${conn.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          summary: e.titulo,
          description: e.descripcion,
          location: e.lugar ?? undefined,
          start: { dateTime: e.startsAt, timeZone: e.zonaHoraria },
          end: { dateTime: e.endsAt, timeZone: e.zonaHoraria },
        }),
      }
    );

    const mapped = mapGoogleEvent(data);
    if (!mapped) {
      throw new ProviderHttpError(502, 'Respuesta incompleta de Google Calendar.');
    }
    return mapped;
  }

  async deleteEvent(conn: ConnectionContext, externalId: string): Promise<void> {
    await this.requestJson<void>(`${GOOGLE_EVENTS_URL}/${encodeURIComponent(externalId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${conn.accessToken}` },
    });
  }
}
