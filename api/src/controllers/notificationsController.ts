import { NextFunction, Request, Response } from 'express';
import { findEventByIdForUser } from '../repository/eventsRepository';
import {
  getEventRemindersForUser,
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  setEventRemindersForUser,
} from '../repository/notificationsRepository';
import { getOrCreatePreferences } from '../repository/preferencesRepository';
import { dispatchNotification } from '../services/notificationDispatcher';
import { parsePositiveId } from './eventsController';

export async function listNotificationsHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = req.query as Record<string, unknown>;
    let page = 1;
    if (query.page !== undefined && query.page !== '') {
      const p = parsePositiveId(String(query.page));
      if (!p) {
        res.status(400).json({ error: 'El parámetro page debe ser un entero positivo.' });
        return;
      }
      page = p;
    }

    let limit = 20;
    if (query.limit !== undefined && query.limit !== '') {
      const l = parsePositiveId(String(query.limit));
      if (!l || l > 50) {
        res.status(400).json({ error: 'El parámetro limit debe ser un entero entre 1 y 50.' });
        return;
      }
      limit = l;
    }

    const soloNoLeidas = query.soloNoLeidas === 'true' || query.soloNoLeidas === '1';
    const data = await listUserNotifications(req.user!.id, { page, limit, soloNoLeidas });
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
}

export async function markNotificationReadHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identificador de notificación inválido.' });
      return;
    }

    const updated = await markNotificationRead(req.user!.id, id);
    if (!updated) {
      res.status(404).json({ error: 'Notificación no encontrada.' });
      return;
    }

    res.status(200).json({ notification: updated });
  } catch (err) {
    next(err);
  }
}

export async function markAllReadHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const updatedCount = await markAllNotificationsRead(req.user!.id);
    res.status(200).json({ marcadas: updatedCount });
  } catch (err) {
    next(err);
  }
}

export async function sendTestNotificationHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await dispatchNotification({
      userId: req.user!.id,
      eventId: null,
      tipo: 'prueba',
      titulo: 'Notificación de prueba',
      cuerpo: 'Tus notificaciones están configuradas correctamente.',
      dedupeKey: `prueba:${req.user!.id}:${Date.now()}`,
      ignorePreferences: true,
    });

    res.status(200).json({
      notification: result.notification,
      enviada: result.sent,
    });
  } catch (err) {
    next(err);
  }
}

export async function getEventRemindersHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const eventId = parsePositiveId(req.params.id);
    if (!eventId) {
      res.status(400).json({ error: 'Identificador de evento inválido.' });
      return;
    }

    const ev = await findEventByIdForUser(eventId, req.user!.id);
    if (!ev) {
      res.status(404).json({ error: 'Evento no encontrado.' });
      return;
    }

    const custom = await getEventRemindersForUser(eventId, req.user!.id);
    const prefs = await getOrCreatePreferences(req.user!.id);
    const minutos = custom ?? prefs.recordatoriosMin;
    const efectivos = req.user!.plan === 'premium' ? minutos.slice(0, 4) : minutos.slice(0, 1);

    res.status(200).json({
      minutos,
      efectivos,
      personalizado: custom !== null,
    });
  } catch (err) {
    next(err);
  }
}

export async function putEventRemindersHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const eventId = parsePositiveId(req.params.id);
    if (!eventId) {
      res.status(400).json({ error: 'Identificador de evento inválido.' });
      return;
    }

    const ev = await findEventByIdForUser(eventId, req.user!.id);
    if (!ev) {
      res.status(404).json({ error: 'Evento no encontrado.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!Array.isArray(body.minutos) || body.minutos.length < 1 || body.minutos.length > 4) {
      res.status(400).json({
        error: 'Debes indicar entre 1 y 4 antelaciones de recordatorio.',
      });
      return;
    }

    const unique: number[] = [];
    for (const item of body.minutos) {
      if (typeof item !== 'number' || !Number.isInteger(item) || item < 5 || item > 10080) {
        res.status(400).json({
          error: 'Cada antelación debe ser un entero entre 5 y 10080 minutos.',
        });
        return;
      }
      if (!unique.includes(item)) {
        unique.push(item);
      }
    }

    if (unique.length > 1 && req.user!.plan !== 'premium') {
      res.status(403).json({
        error: 'Esta función es solo para el plan premium.',
        codigo: 'PREMIUM_REQUERIDO',
      });
      return;
    }

    const saved = await setEventRemindersForUser(eventId, req.user!.id, unique);
    res.status(200).json({ minutos: saved });
  } catch (err) {
    next(err);
  }
}
