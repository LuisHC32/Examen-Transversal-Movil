import { Router } from 'express';
import {
  listNotificationsHandler,
  markAllReadHandler,
  markNotificationReadHandler,
  sendTestNotificationHandler,
} from '../controllers/notificationsController';
import { createNotificationTestRateLimiter } from '../middleware/rateLimit';
import { requireAuth } from '../middleware/requireAuth';

export function createNotificationsRouter(): Router {
  const router = Router();
  const testLimiter = createNotificationTestRateLimiter(5);

  router.use(requireAuth);
  router.get('/', listNotificationsHandler);
  router.post('/read-all', markAllReadHandler);
  router.post('/test', testLimiter, sendTestNotificationHandler);
  router.patch('/:id/read', markNotificationReadHandler);

  return router;
}
