import { Router } from 'express';
import {
  forgotPassword,
  login,
  me,
  register,
  resetPassword,
} from '../controllers/authController';
import { requireAuth } from '../middleware/requireAuth';
import { createAuthRateLimiter } from '../middleware/rateLimit';

export function createAuthRouter(rateLimitMax?: number): Router {
  const router = Router();
  const loginLimiter = createAuthRateLimiter(rateLimitMax);
  const forgotLimiter = createAuthRateLimiter(rateLimitMax);

  router.post('/register', register);
  router.post('/login', loginLimiter, login);
  router.get('/me', requireAuth, me);
  router.post('/forgot', forgotLimiter, forgotPassword);
  router.post('/reset', resetPassword);

  return router;
}
