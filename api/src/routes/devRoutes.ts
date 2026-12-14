import { Router, Request, Response, NextFunction } from 'express';
import { isDevEndpointsEnabled } from '../config';
import { requireAuth } from '../middleware/requireAuth';
import { runReminderTick } from '../services/reminderScheduler';

export function createDevRouter(): Router {
  const router = Router();

  router.use((_req: Request, res: Response, next: NextFunction) => {
    if (!isDevEndpointsEnabled()) {
      res.status(404).json({ error: 'Ruta no encontrada.' });
      return;
    }
    next();
  });

  router.use(requireAuth);

  router.post('/reminders/run', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      let now = new Date();
      if (body.now !== undefined && body.now !== null && body.now !== '') {
        if (typeof body.now !== 'string') {
          res.status(400).json({ error: 'El parámetro now debe ser una fecha ISO válida.' });
          return;
        }
        const parsed = new Date(body.now);
        if (Number.isNaN(parsed.getTime())) {
          res.status(400).json({ error: 'El parámetro now debe ser una fecha ISO válida.' });
          return;
        }
        now = parsed;
      }

      const result = await runReminderTick({ now });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
