import { getToken } from './session';

export class ApiError extends Error {
  readonly status: number;
  readonly codigo?: string;
  readonly data?: unknown;

  constructor(status: number, message: string, codigo?: string, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.codigo = codigo;
    this.data = data;
  }
}

export class NetworkError extends Error {
  constructor(message = 'No se pudo conectar con el servidor.') {
    super(message);
    this.name = 'NetworkError';
  }
}

type UnauthorizedHandler = () => void | Promise<void>;

let unauthorizedHandler: UnauthorizedHandler | null = null;
let unauthorizedTriggered = false;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

export function resetUnauthorizedGuard(): void {
  unauthorizedTriggered = false;
}

export function getApiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';
  return configured.replace(/\/+$/, '');
}

export interface ApiFetchOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
  skipAuth?: boolean;
  rawBody?: string;
  responseType?: 'json' | 'text';
}

export async function apiFetch<T = unknown>(
  path: string,
  options: ApiFetchOptions = {}
): Promise<T> {
  const {
    method = 'GET',
    body,
    headers = {},
    timeoutMs = 10000,
    skipAuth = false,
    rawBody,
    responseType = 'json',
  } = options;

  const url = path.startsWith('http://') || path.startsWith('https://')
    ? path
    : `${getApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;

  const requestHeaders: Record<string, string> = {
    Accept: responseType === 'text' ? 'text/calendar, text/plain, */*' : 'application/json',
    ...headers,
  };

  if (!skipAuth) {
    const token = getToken();
    if (token) {
      requestHeaders.Authorization = `Bearer ${token}`;
    }
  }

  let fetchBody: string | undefined;
  if (rawBody !== undefined) {
    fetchBody = rawBody;
  } else if (body !== undefined) {
    requestHeaders['Content-Type'] = requestHeaders['Content-Type'] || 'application/json';
    fetchBody = JSON.stringify(body);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: requestHeaders,
      body: fetchBody,
      signal: controller.signal,
    });
  } catch {
    clearTimeout(timer);
    throw new NetworkError();
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') || '';
  let parsed: unknown = null;
  if (responseType === 'text' && response.ok) {
    return (await response.text()) as T;
  }

  const text = await response.text();
  if (text.length > 0 && contentType.includes('application/json')) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  } else if (text.length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!response.ok) {
    const errBody =
      parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    const message =
      (errBody && typeof errBody.error === 'string' && errBody.error) ||
      'Ocurrió un error al comunicarse con el servidor.';
    const codigo = errBody && typeof errBody.codigo === 'string' ? errBody.codigo : undefined;

    if (response.status === 401 && !skipAuth && !unauthorizedTriggered) {
      unauthorizedTriggered = true;
      if (unauthorizedHandler) {
        try {
          await unauthorizedHandler();
        } catch {
          // Evitar errores secundarios al cerrar sesión
        }
      }
    }

    throw new ApiError(response.status, message, codigo, parsed);
  }

  return parsed as T;
}
