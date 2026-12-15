process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT || '3001';
process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5433/eventos_test';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'secreto-de-pruebas-automatizadas-muy-largo-1234567890';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
process.env.CORS_ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:8081';
process.env.AUTH_RATE_LIMIT_MAX = process.env.AUTH_RATE_LIMIT_MAX || '10';
process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || 'http://localhost:3000';
process.env.PUSH_MODE = process.env.PUSH_MODE || 'simulado';
process.env.ENABLE_PLAN_TOGGLE = process.env.ENABLE_PLAN_TOGGLE ?? 'true';
process.env.ENABLE_DEV_ENDPOINTS = process.env.ENABLE_DEV_ENDPOINTS ?? 'true';
// 32 bytes fijos solo para entorno de pruebas
process.env.TOKEN_ENCRYPTION_KEY =
  process.env.TOKEN_ENCRYPTION_KEY ||
  Buffer.from('0123456789abcdef0123456789abcdef', 'utf8').toString('base64');
// Aislar pruebas automatizadas de credenciales OAuth locales en api/.env
process.env.GOOGLE_CLIENT_ID = '';
process.env.GOOGLE_CLIENT_SECRET = '';
process.env.MICROSOFT_CLIENT_ID = '';
process.env.MICROSOFT_CLIENT_SECRET = '';
process.env.NOMINATIM_URL = process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
process.env.NOMINATIM_USER_AGENT =
  process.env.NOMINATIM_USER_AGENT || 'EventosHernandezLuisTest/1.0 (test@example.com)';
