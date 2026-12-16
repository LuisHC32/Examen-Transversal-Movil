const PLACEHOLDER_JWT_SECRETS = new Set([
  'cambia-esto-por-un-secreto-de-al-menos-32-caracteres',
  'changeme',
  'secret',
  'your-secret-key',
  'supersecret',
  'jwt-secret',
]);

const PLACEHOLDER_ENCRYPTION_KEYS = new Set([
  'cambia-esto-por-32-bytes-en-base64',
  'changeme',
]);

const EXAMPLE_DOMAIN_RE = /\bexample\.(com|org|net|edu)\b|\bejemplo\.(cl|com|org|net)\b/i;

export function hasExampleDomain(value: string): boolean {
  return EXAMPLE_DOMAIN_RE.test(value);
}

export type PushMode = 'simulado' | 'expo';

export function getAllowedOrigins(raw?: string): string[] {
  const source = raw !== undefined ? raw : process.env.CORS_ORIGIN ?? '';
  return source
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0);
}

export function getJwtSecret(): string {
  return process.env.JWT_SECRET ?? '';
}

export function getJwtExpiresIn(): string {
  return process.env.JWT_EXPIRES_IN || '7d';
}

export function getPushMode(): PushMode {
  const mode = (process.env.PUSH_MODE || 'simulado').trim();
  return mode === 'expo' ? 'expo' : 'simulado';
}

export function getPublicBaseUrl(): string {
  return (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

export function isPlanToggleEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.ENABLE_PLAN_TOGGLE === 'true';
}

export function isDevEndpointsEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.ENABLE_DEV_ENDPOINTS === 'true';
}

export function decodeEncryptionKey(raw?: string): Buffer | null {
  const value = (raw ?? process.env.TOKEN_ENCRYPTION_KEY ?? '').trim();
  if (!value || PLACEHOLDER_ENCRYPTION_KEYS.has(value)) {
    return null;
  }
  if (!/^[A-Za-z0-9+/]+=*$/.test(value)) {
    return null;
  }
  const buf = Buffer.from(value, 'base64');
  if (buf.length !== 32) {
    return null;
  }
  return buf;
}

export function assertConfig(env: NodeJS.ProcessEnv = process.env): void {
  const isProd = env.NODE_ENV === 'production';

  const jwtSecret = (env.JWT_SECRET ?? '').trim();
  if (!jwtSecret || jwtSecret.length < 32 || PLACEHOLDER_JWT_SECRETS.has(jwtSecret.toLowerCase())) {
    throw new Error(
      'Configuración inválida: JWT_SECRET es obligatorio, debe tener al menos 32 caracteres y no puede ser un valor de ejemplo.'
    );
  }

  const origins = getAllowedOrigins(env.CORS_ORIGIN ?? '');
  if (origins.some((o) => o === '*')) {
    throw new Error('Configuración inválida: CORS_ORIGIN no puede contener "*".');
  }
  if (isProd && origins.length === 0) {
    throw new Error('Configuración inválida: CORS_ORIGIN es obligatorio en producción.');
  }

  if (isProd && env.ENABLE_PLAN_TOGGLE === 'true') {
    throw new Error('Configuración inválida: ENABLE_PLAN_TOGGLE no puede estar activo en producción.');
  }

  if (isProd && env.ENABLE_DEV_ENDPOINTS === 'true') {
    throw new Error('Configuración inválida: ENABLE_DEV_ENDPOINTS no puede estar activo en producción.');
  }

  const encKey = decodeEncryptionKey(env.TOKEN_ENCRYPTION_KEY);
  if (!encKey) {
    throw new Error(
      'Configuración inválida: TOKEN_ENCRYPTION_KEY debe ser una clave base64 que decodifique exactamente a 32 bytes.'
    );
  }

  const pushMode = (env.PUSH_MODE ?? 'simulado').trim();
  if (pushMode !== 'simulado' && pushMode !== 'expo') {
    throw new Error('Configuración inválida: PUSH_MODE solo puede ser "simulado" o "expo".');
  }
  if (pushMode === 'expo' && !(env.EXPO_PUSH_URL ?? '').trim()) {
    throw new Error('Configuración inválida: EXPO_PUSH_URL es obligatorio cuando PUSH_MODE=expo.');
  }

  const recUrl = (env.RECOMMENDATIONS_URL ?? '').trim();
  if (isProd && recUrl && !recUrl.startsWith('https://')) {
    throw new Error('Configuración inválida: RECOMMENDATIONS_URL debe usar https:// en producción.');
  }

  if (env.NODE_ENV !== 'test') {
    const nominatimUa = (env.NOMINATIM_USER_AGENT ?? '').trim();
    const nominatimEmail = (env.NOMINATIM_EMAIL ?? '').trim();
    if (
      (nominatimUa && hasExampleDomain(nominatimUa)) ||
      (nominatimEmail && hasExampleDomain(nominatimEmail))
    ) {
      console.warn(
        'Advertencia: NOMINATIM_USER_AGENT o NOMINATIM_EMAIL usa un dominio de ejemplo. Nominatim puede devolver 403; configura un identificador o correo real.'
      );
    }
  }
}
