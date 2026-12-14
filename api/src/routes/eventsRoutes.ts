import { Router } from 'express';
import {
  deleteAttendanceHandler,
  listAttendeesHandler,
  putAttendanceHandler,
} from '../controllers/attendanceController';
import {
  changeStatusHandler,
  createEventHandler,
  deleteEventHandler,
  exportEventIcsHandler,
  getChangesHandler,
  getEventHandler,
  getRecommendationsHandler,
  listEventsHandler,
  updateEventHandler,
} from '../controllers/eventsController';
import {
  getEventRemindersHandler,
  putEventRemindersHandler,
} from '../controllers/notificationsController';
import { requireAuth } from '../middleware/requireAuth';

export function createEventsRouter(): Router {
  const router = Router();

  router.use(requireAuth);

  // /changes debe declararse antes de /:id
  router.get('/changes', getChangesHandler);

  router.get('/', listEventsHandler);
  router.post('/', createEventHandler);
  router.get('/:id', getEventHandler);
  router.put('/:id', updateEventHandler);
  router.patch('/:id', updateEventHandler);
  router.delete('/:id', deleteEventHandler);
  router.post('/:id/status', changeStatusHandler);

  router.put('/:id/attendance', putAttendanceHandler);
  router.delete('/:id/attendance', deleteAttendanceHandler);
  router.get('/:id/attendees', listAttendeesHandler);
  router.get('/:id/reminders', getEventRemindersHandler);
  router.put('/:id/reminders', putEventRemindersHandler);
  router.get('/:id/export.ics', exportEventIcsHandler);
  router.get('/:id/recomendaciones', getRecommendationsHandler);

  return router;
}
