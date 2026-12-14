import { parseRetryAfterHeader } from './retry';
import {
  CalendarProvider,
  ConnectionContext,
  ExternalEvent,
  ExternalEventInput,
  ProviderHttpError,
  ProviderTokens,
} from './types';

export interface OutlookProviderConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

const MS_AUTH_URL = 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize';
const MS_TOKEN_URL = 'https://login.microsoftonline.com/common/oauth2/v2.0/token';
const GRAPH_EVENTS_URL = 'https://graph.microsoft.com/v1.0/me/events';
const GRAPH_VIEW_URL = 'https://graph.microsoft.com/v1.0/me/calendarView';
const MS_SCOPES = 'Calendars.ReadWrite offline_access User.Read';

interface GraphEventPayload {
  id?: string;
  subject?: string;
  bodyPreview?: string;
  location?: { displayName?: string };
  changeKey?: string;
  start?: { dateTime?: string; timeZone?: string };
  end?: { dateTime?: string; timeZone?: string };
}

function normalizeGraphDate(raw?: string): string | null {
  if (!raw) return null;
  const isoCandidate = raw.endsWith('Z') ? raw : `${raw}Z`;
  const parsed = new Date(isoCandidate);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function mapGraphEvent(item: GraphEventPayload): ExternalEvent | null {
  if (!item.id) return null;
  const startsAt = normalizeGraphDate(item.start?.dateTime);
  const endsAt = normalizeGraphDate(item.end?.dateTime);
  if (!startsAt || !endsAt) return null;

  return {
    externalId: item.id,
    titulo: (item.subject || 'Evento de Outlook').slice(0, 120),
    descripcion: (item.bodyPreview || '').slice(0, 2000),
    lugar: item.location?.displayName ? item.location.displayName.slice(0, 200) : null,
    startsAt,
    endsAt,
    etag: item.changeKey,
  };
}

export class OutlookCalendarProvider implements CalendarProvider {
  readonly nombre = 'outlook' as const;
  readonly modo = 'real' as const;

  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly redirectUri: string;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;

  constructor(config: OutlookProviderConfig) {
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
      scope: MS_SCOPES,
      state,
    });
    return `${MS_AUTH_URL}?${params.toString()}`;
  }

  private async requestJson<T>(url: string, init: RequestInit): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(url, { ...init, signal: controller.signal });
      if (!res.ok) {
        const retryAfterMs = parseRetryAfterHeader(res.headers?.get?.('retry-after') ?? null);
        throw new ProviderHttpError(res.status, `Error de Outlook Calendar (${res.status})`, retryAfterMs);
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
      scope: MS_SCOPES,
    });

    const data = await this.requestJson<{
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    }>(MS_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? null,
      expiresAt: data.expires_in ? new Date(Date.now() + data.expires_in * 1000) : null,
      cuenta: 'Outlook Calendar',
    };
  }

  async refreshTokens(refreshToken: string): Promise<ProviderTokens> {
    const body = new URLSearchParams({
      refresh_token: refreshToken,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      grant_type: 'refresh_token',
      scope: MS_SCOPES,
    });

    const data = await this.requestJson<{
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    }>(MS_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? refreshToken,
      expiresAt: data.expires_in ? new Date(Date.now() + data.expires_in * 1000) : null,
    };
  }

  async listEvents(conn: ConnectionContext, desde: Date, hasta: Date): Promise<ExternalEvent[]> {
    const params = new URLSearchParams({
      startDateTime: desde.toISOString(),
      endDateTime: hasta.toISOString(),
      $top: '500',
    });

    const data = await this.requestJson<{ value?: GraphEventPayload[] }>(
      `${GRAPH_VIEW_URL}?${params.toString()}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${conn.accessToken}`,
          Prefer: 'outlook.timezone="UTC"',
        },
      }
    );

    const mapped: ExternalEvent[] = [];
    for (const item of data.value ?? []) {
      const ev = mapGraphEvent(item);
      if (ev) mapped.push(ev);
    }
    return mapped;
  }

  async createEvent(conn: ConnectionContext, e: ExternalEventInput): Promise<ExternalEvent> {
    const data = await this.requestJson<GraphEventPayload>(GRAPH_EVENTS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${conn.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        subject: e.titulo,
        body: { contentType: 'text', content: e.descripcion },
        location: e.lugar ? { displayName: e.lugar } : undefined,
        start: { dateTime: e.startsAt.replace(/Z$/, ''), timeZone: 'UTC' },
        end: { dateTime: e.endsAt.replace(/Z$/, ''), timeZone: 'UTC' },
      }),
    });

    const mapped = mapGraphEvent(data);
    if (!mapped) {
      throw new ProviderHttpError(502, 'Respuesta incompleta de Outlook Calendar.');
    }
    return mapped;
  }

  async updateEvent(
    conn: ConnectionContext,
    externalId: string,
    e: ExternalEventInput
  ): Promise<ExternalEvent> {
    const data = await this.requestJson<GraphEventPayload>(
      `${GRAPH_EVENTS_URL}/${encodeURIComponent(externalId)}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${conn.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          subject: e.titulo,
          body: { contentType: 'text', content: e.descripcion },
          location: e.lugar ? { displayName: e.lugar } : undefined,
          start: { dateTime: e.startsAt.replace(/Z$/, ''), timeZone: 'UTC' },
          end: { dateTime: e.endsAt.replace(/Z$/, ''), timeZone: 'UTC' },
        }),
      }
    );

    const mapped = mapGraphEvent(data);
    if (!mapped) {
      throw new ProviderHttpError(502, 'Respuesta incompleta de Outlook Calendar.');
    }
    return mapped;
  }

  async deleteEvent(conn: ConnectionContext, externalId: string): Promise<void> {
    await this.requestJson<void>(`${GRAPH_EVENTS_URL}/${encodeURIComponent(externalId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${conn.accessToken}` },
    });
  }
}
