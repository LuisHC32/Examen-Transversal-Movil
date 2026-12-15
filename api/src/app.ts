import express, { Express, NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { getAllowedOrigins } from './config';
import { createAuthRouter } from './routes/authRoutes';
import { createCalendarsRouter } from './routes/calendarsRoutes';
import { createDevicesRouter } from './routes/devicesRoutes';
import { createDevRouter } from './routes/devRoutes';
import { createEventsRouter } from './routes/eventsRoutes';
import { createGeoRouter } from './routes/geoRoutes';
import { createNotificationsRouter } from './routes/notificationsRoutes';
import { createPublicRouter } from './routes/publicRoutes';
import { createUsersRouter } from './routes/usersRoutes';

export interface CreateAppOptions {
  authRateLimitMax?: number;
  geoRateLimitMax?: number;
}

export function createApp(options?: CreateAppOptions): Express {
  const app = express();

  const trustProxy =
    process.env.TRUST_PROXY === 'true' ||
    (process.env.NODE_ENV === 'production' && process.env.TRUST_PROXY !== 'false');
  if (trustProxy) {
    app.set('trust proxy', 1);
  }

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        const allowed = getAllowedOrigins();
        if (allowed.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
    })
  );

  app.use(express.json({ limit: '50kb' }));

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.use('/auth', createAuthRouter(options?.authRateLimitMax));
  app.use('/users', createUsersRouter());
  app.use('/events', createEventsRouter());
  app.use('/devices', createDevicesRouter());
  app.use('/notifications', createNotificationsRouter());
  app.use('/calendars', createCalendarsRouter());
  app.use('/geo', createGeoRouter(options?.geoRateLimitMax));
  app.use('/public', createPublicRouter());
  app.use('/internal', createDevRouter());

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Ruta no encontrada.' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const errorObj = err as { type?: string; status?: number; statusCode?: number };
    if (errorObj?.type === 'entity.too.large' || errorObj?.status === 413) {
      res.status(413).json({ error: 'El cuerpo de la solicitud supera el tamaño permitido.' });
      return;
    }
    if (
      errorObj?.type === 'entity.parse.failed' ||
      (err instanceof SyntaxError && (errorObj?.status === 400 || errorObj?.statusCode === 400))
    ) {
      res.status(400).json({ error: 'JSON inválido en el cuerpo de la solicitud.' });
      return;
    }

    if (process.env.NODE_ENV !== 'test') {
      const message = err instanceof Error ? err.message : 'Error desconocido';
      console.error('[API error]', message);
    }

    res.status(500).json({ error: 'Error interno del servidor' });
  });

  return app;
}

export const app = createApp();
