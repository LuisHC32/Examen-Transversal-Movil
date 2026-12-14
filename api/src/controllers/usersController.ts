import { Request, Response, NextFunction } from 'express';
import { isPlanToggleEnabled } from '../config';
import {
  getOrCreatePreferences,
  TextScale,
  updatePreferences,
  UserPreferencesPatch,
} from '../repository/preferencesRepository';
import {
  getUserProfileSummary,
  updateUserName,
  updateUserPlan,
} from '../repository/usersRepository';
import { UserPlan } from '../types/express';

const HH_MM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const VALID_TEXT_SCALES: ReadonlySet<string> = new Set(['normal', 'grande', 'muy_grande']);

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function readBoolean(value: unknown, field: string): { value: boolean } | { error: string } {
  if (typeof value !== 'boolean') {
    return { error: `El campo «${field}» debe ser verdadero o falso.` };
  }
  return { value };
}

function readReminders(value: unknown): { value: number[] } | { error: string } {
  if (!Array.isArray(value) || value.length < 1 || value.length > 4) {
    return { error: 'Debes indicar entre 1 y 4 antelaciones de recordatorio.' };
  }
  const seen = new Set<number>();
  const result: number[] = [];
  for (const item of value) {
    if (typeof item !== 'number' || !Number.isInteger(item) || item < 5 || item > 10080) {
      return { error: 'Cada antelación debe ser un número entero entre 5 y 10080 minutos.' };
    }
    if (!seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return { value: result };
}

function readQuietHour(value: unknown, field: string): { value: string | null } | { error: string } {
  if (value === null) {
    return { value: null };
  }
  if (typeof value !== 'string' || !HH_MM_RE.test(value)) {
    return { error: `El campo «${field}» debe tener formato HH:mm (por ejemplo 22:00).` };
  }
  return { value };
}

export async function getProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = req.user!;
    const [preferencias, resumen] = await Promise.all([
      getOrCreatePreferences(user.id),
      getUserProfileSummary(user.id),
    ]);

    const isPremium = user.plan === 'premium';
    res.status(200).json({
      user,
      plan: user.plan,
      capacidades: {
        cambioPlanDemo: isPlanToggleEnabled(),
        maxRecordatoriosPorEvento: isPremium ? 4 : 1,
        maxCalendarios: isPremium ? 2 : 1,
        autoSyncCalendario: isPremium,
        exportacionMasivaIcs: isPremium,
        maxRecomendaciones: isPremium ? 10 : 3,
      },
      preferencias,
      resumen,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateMe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.nombre !== 'string') {
      res.status(400).json({ error: 'El nombre es obligatorio.' });
      return;
    }
    const nombre = body.nombre.trim();
    if (nombre.length < 1 || nombre.length > 80) {
      res.status(400).json({ error: 'El nombre debe tener entre 1 y 80 caracteres.' });
      return;
    }

    const updated = await updateUserName(req.user!.id, nombre);
    if (!updated) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    res.status(200).json({ user: updated });
  } catch (err) {
    next(err);
  }
}

export async function getPreferences(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const preferencias = await getOrCreatePreferences(req.user!.id);
    res.status(200).json({ preferencias });
  } catch (err) {
    next(err);
  }
}

export async function patchPreferences(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: UserPreferencesPatch = {};

    const boolFields: Array<[keyof UserPreferencesPatch, string]> = [
      ['pushActivado', 'pushActivado'],
      ['canalRecordatorios', 'canalRecordatorios'],
      ['canalCambiosEstado', 'canalCambiosEstado'],
      ['altoContraste', 'altoContraste'],
      ['reducirMovimiento', 'reducirMovimiento'],
      ['atajosTeclado', 'atajosTeclado'],
    ];

    for (const [key, label] of boolFields) {
      if (body[key] !== undefined) {
        const parsed = readBoolean(body[key], label);
        if ('error' in parsed) {
          res.status(400).json({ error: parsed.error });
          return;
        }
        (patch as Record<string, unknown>)[key] = parsed.value;
      }
    }

    if (body.recordatoriosMin !== undefined) {
      const parsed = readReminders(body.recordatoriosMin);
      if ('error' in parsed) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      patch.recordatoriosMin = parsed.value;
    }

    if (body.silencioDesde !== undefined) {
      const parsed = readQuietHour(body.silencioDesde, 'silencioDesde');
      if ('error' in parsed) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      patch.silencioDesde = parsed.value;
    }

    if (body.silencioHasta !== undefined) {
      const parsed = readQuietHour(body.silencioHasta, 'silencioHasta');
      if ('error' in parsed) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      patch.silencioHasta = parsed.value;
    }

    if (body.zonaHoraria !== undefined) {
      if (
        typeof body.zonaHoraria !== 'string' ||
        body.zonaHoraria.trim().length === 0 ||
        body.zonaHoraria.length > 60 ||
        !isValidTimeZone(body.zonaHoraria.trim())
      ) {
        res.status(400).json({ error: 'La zona horaria debe ser una zona IANA válida.' });
        return;
      }
      patch.zonaHoraria = body.zonaHoraria.trim();
    }

    if (body.escalaTexto !== undefined) {
      if (typeof body.escalaTexto !== 'string' || !VALID_TEXT_SCALES.has(body.escalaTexto)) {
        res.status(400).json({
          error: 'La escala de texto debe ser «normal», «grande» o «muy_grande».',
        });
        return;
      }
      patch.escalaTexto = body.escalaTexto as TextScale;
    }

    const current = await getOrCreatePreferences(req.user!.id);
    const nextDesde =
      patch.silencioDesde !== undefined ? patch.silencioDesde : current.silencioDesde;
    const nextHasta =
      patch.silencioHasta !== undefined ? patch.silencioHasta : current.silencioHasta;

    if ((nextDesde === null) !== (nextHasta === null)) {
      res.status(400).json({
        error: 'Debes indicar tanto la hora de inicio como la hora de fin del horario de silencio.',
      });
      return;
    }

    const preferencias = await updatePreferences(req.user!.id, patch);
    res.status(200).json({ preferencias });
  } catch (err) {
    next(err);
  }
}

export async function updatePlan(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!isPlanToggleEnabled()) {
      res.status(404).json({ error: 'Ruta no encontrada.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.plan !== 'free' && body.plan !== 'premium') {
      res.status(400).json({ error: 'El plan debe ser «free» o «premium».' });
      return;
    }

    const updated = await updateUserPlan(req.user!.id, body.plan as UserPlan);
    if (!updated) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    res.status(200).json({ user: updated, plan: updated.plan });
  } catch (err) {
    next(err);
  }
}
