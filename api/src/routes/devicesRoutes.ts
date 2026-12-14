import { Router } from 'express';
import {
  registerDeviceHandler,
  unregisterDeviceHandler,
} from '../controllers/devicesController';
import { requireAuth } from '../middleware/requireAuth';

export function createDevicesRouter(): Router {
  const router = Router();
  router.use(requireAuth);
  router.post('/', registerDeviceHandler);
  router.delete('/:deviceId', unregisterDeviceHandler);
  return router;
}
