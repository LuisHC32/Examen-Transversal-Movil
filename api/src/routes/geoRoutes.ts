import { Router, Request, Response, NextFunction } from 'express';
import { createGeoRateLimiter } from '../middleware/rateLimit';
import { requireAuth } from '../middleware/requireAuth';
import { reverseLocation, searchLocations } from '../services/geo/nominatim';

export function createGeoRouter(rateLimitMax = 60): Router {
  const router = Router();
  const limiter = createGeoRateLimiter(rateLimitMax);

  router.use(requireAuth);
  router.use(limiter);

  router.get('/search', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (q.length < 3 || q.length > 120) {
        res.status(400).json({
          error: 'La búsqueda de ubicación debe tener entre 3 y 120 caracteres.',
        });
        return;
      }

      const data = await searchLocations(q);
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  });

  router.get('/reverse', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const lat = Number(req.query.lat);
      const lon = Number(req.query.lon);
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        lat < -90 ||
        lat > 90 ||
        lon < -180 ||
        lon > 180
      ) {
        res.status(400).json({ error: 'Las coordenadas lat y lon no son válidas.' });
        return;
      }

      const data = await reverseLocation(lat, lon);
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
