import { ProviderHttpError } from './types';

export interface WithRetryOptions {
  intentos?: number;
  baseMs?: number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  onUnauthorized?: () => Promise<boolean>;
}

export function parseRetryAfterHeader(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const trimmed = headerValue.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed) * 1000;
  }
  const asDate = Date.parse(trimmed);
  if (!Number.isNaN(asDate)) {
    return Math.max(0, asDate - Date.now());
  }
  return undefined;
}

function isRetryableProviderError(err: unknown): boolean {
  if (err instanceof ProviderHttpError) {
    return err.status === 429 || err.status >= 500;
  }
  if (err instanceof Error) {
    // Errores de red o timeout de AbortController
    if (err.name === 'AbortError' || err.name === 'TypeError' || /fetch|network|timeout|ECONN/i.test(err.message)) {
      return true;
    }
  }
  return false;
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  opts: WithRetryOptions = {}
): Promise<T> {
  const maxAttempts = Math.max(1, opts.intentos ?? 3);
  const baseMs = opts.baseMs ?? 500;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const random = opts.random ?? Math.random;

  let refreshedOnce = false;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;

      if (
        err instanceof ProviderHttpError &&
        err.status === 401 &&
        !refreshedOnce &&
        opts.onUnauthorized
      ) {
        refreshedOnce = true;
        const refreshed = await opts.onUnauthorized();
        if (refreshed) {
          // Reintentar inmediatamente tras refrescar el token sin consumir otro ciclo de backoff
          attempt -= 1;
          continue;
        }
        throw err;
      }

      if (!isRetryableProviderError(err) || attempt >= maxAttempts) {
        throw err;
      }

      let delayMs = baseMs * Math.pow(2, attempt - 1) + Math.floor(random() * 150);
      if (err instanceof ProviderHttpError && err.status === 429 && err.retryAfterMs !== undefined) {
        delayMs = Math.max(0, err.retryAfterMs);
      }

      await sleep(delayMs);
    }
  }

  throw lastError;
}
