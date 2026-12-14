import { Router } from 'express';
import {
  getPreferences,
  getProfile,
  patchPreferences,
  updateMe,
  updatePlan,
} from '../controllers/usersController';
import { requireAuth } from '../middleware/requireAuth';

export function createUsersRouter(): Router {
  const router = Router();

  router.use(requireAuth);
  router.get('/me/profile', getProfile);
  router.patch('/me', updateMe);
  router.get('/me/preferences', getPreferences);
  router.patch('/me/preferences', patchPreferences);
  router.put('/me/plan', updatePlan);

  return router;
}
