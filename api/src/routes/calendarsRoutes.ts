import express, { Router } from 'express';
import {
  connectProviderHandler,
  disconnectProviderHandler,
  exportAllIcsHandler,
  importIcsHandler,
  importProviderHandler,
  listConnectionsHandler,
  oauthCallbackHandler,
  patchProviderHandler,
  previewProviderEventsHandler,
  syncProviderHandler,
} from '../controllers/calendarsController';
import { requireAuth } from '../middleware/requireAuth';
import { requirePremium } from '../middleware/requirePremium';

export function createCalendarsRouter(): Router {
  const router = Router();

  // Callback OAuth es público (protegido por state firmado HS256 de un solo uso)
  router.get('/:provider/callback', oauthCallbackHandler);

  router.use(requireAuth);

  router.get('/connections', listConnectionsHandler);
  router.get('/export.ics', requirePremium, exportAllIcsHandler);
  router.post(
    '/import/ics',
    express.text({ type: ['text/calendar', 'text/plain'], limit: '512kb' }),
    importIcsHandler
  );

  router.post('/:provider/connect', connectProviderHandler);
  router.delete('/:provider', disconnectProviderHandler);
  router.patch('/:provider', patchProviderHandler);
  router.post('/:provider/sync', syncProviderHandler);
  router.get('/:provider/events', previewProviderEventsHandler);
  router.post('/:provider/import', importProviderHandler);

  return router;
}
