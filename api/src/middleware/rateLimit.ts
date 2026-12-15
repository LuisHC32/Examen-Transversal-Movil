import { rateLimit, RateLimitRequestHandler } from 'express-rate-limit';
import { Request } from 'express';

export function createAuthRateLimiter(max?: number): RateLimitRequestHandler {
  const configured = Number(process.env.AUTH_RATE_LIMIT_MAX || 10);
  const limit = max ?? (Number.isFinite(configured) && configured > 0 ? configured : 10);

  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Demasiados intentos. Inténtalo nuevamente en unos minutos.' },
    validate: { xForwardedForHeader: false },
  });
}

export function createGeoRateLimiter(max = 60): RateLimitRequestHandler {
  return rateLimit({
    windowMs: 60 * 1000,
    limit: max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req: Request) => (req.user ? `user:${req.user.id}` : 'anon'),
    message: { error: 'Has superado el límite de búsquedas de ubicación por minuto.' },
    validate: { xForwardedForHeader: false, default: false },
  });
}

export function createNotificationTestRateLimiter(max = 5): RateLimitRequestHandler {
  return rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req: Request) => req.user?.plan === 'premium',
    keyGenerator: (req: Request) => (req.user ? `user:${req.user.id}` : 'anon'),
    message: { error: 'Límite de notificaciones de prueba alcanzado. Inténtalo más tarde.' },
    validate: { xForwardedForHeader: false, default: false },
  });
}
