import { NextFunction, Request, Response } from 'express';
import {
  listEventAttendees,
  removeAttendance,
  upsertAttendance,
} from '../repository/attendanceRepository';
import { AttendanceStatus, findEventByIdForUser } from '../repository/eventsRepository';
import { publishEventChange } from '../services/realtime/hub';
import { parsePositiveId } from './eventsController';

const VALID_ATTENDANCE: ReadonlySet<string> = new Set(['asistire', 'quizas', 'no_asistire']);

export async function putAttendanceHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identificador de evento inválido.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.estado !== 'string' || !VALID_ATTENDANCE.has(body.estado)) {
      res.status(400).json({
        error: 'El estado de asistencia debe ser «asistire», «quizas» o «no_asistire».',
      });
      return;
    }

    const result = await upsertAttendance(id, req.user!.id, body.estado as AttendanceStatus);
    if (result.status === 'not_found') {
      res.status(404).json({ error: 'Evento no encontrado.' });
      return;
    }
    if (result.status === 'not_allowed_status') {
      res.status(409).json({
        error:
          result.eventStatus === 'suspendido'
            ? 'Este evento está suspendido y no acepta confirmaciones de asistencia.'
            : 'Solo se puede confirmar asistencia en eventos publicados o en curso.',
        codigo: 'ESTADO_NO_PERMITE_RSVP',
      });
      return;
    }
    if (result.status === 'capacity_full') {
      res.status(409).json({
        error: 'Este evento ya alcanzó su cupo máximo de asistentes.',
        codigo: 'CUPO_LLENO',
      });
      return;
    }

    const eventForRealtime = await findEventByIdForUser(id, req.user!.id);
    if (eventForRealtime) {
      await publishEventChange('attendance.updated', eventForRealtime, req.user!.id, {
        attendance: result.attendance,
        asistentesConfirmados: result.asistentesConfirmados,
      });
    }

    res.status(200).json({
      attendance: result.attendance,
      asistentesConfirmados: result.asistentesConfirmados,
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteAttendanceHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identificador de evento inválido.' });
      return;
    }

    const result = await removeAttendance(id, req.user!.id);
    if (result.status === 'not_found') {
      res.status(404).json({ error: 'Evento no encontrado.' });
      return;
    }

    const eventForRealtime = await findEventByIdForUser(id, req.user!.id);
    if (eventForRealtime) {
      await publishEventChange('attendance.updated', eventForRealtime, req.user!.id, {
        attendance: null,
        asistentesConfirmados: eventForRealtime.asistentesConfirmados,
      });
    }

    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

export async function listAttendeesHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identificador de evento inválido.' });
      return;
    }

    const attendees = await listEventAttendees(id, req.user!.id);
    if (!attendees) {
      res.status(404).json({ error: 'Evento no encontrado.' });
      return;
    }

    res.status(200).json({ asistentes: attendees });
  } catch (err) {
    next(err);
  }
}
