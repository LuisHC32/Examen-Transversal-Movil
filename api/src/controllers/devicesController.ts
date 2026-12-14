import { NextFunction, Request, Response } from 'express';
import {
  deleteDeviceByDeviceId,
  DevicePlatform,
  upsertDeviceToken,
} from '../repository/devicesRepository';

const EXPO_TOKEN_RE = /^(ExponentPushToken|ExpoPushToken)\[[^\]]{3,200}\]$/;
const VALID_PLATFORMS: ReadonlySet<string> = new Set(['android', 'ios', 'web']);

export async function registerDeviceHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;

    const expoPushToken = typeof body.expoPushToken === 'string' ? body.expoPushToken.trim() : '';
    if (!EXPO_TOKEN_RE.test(expoPushToken)) {
      res.status(400).json({
        error: 'El token push debe tener el formato ExponentPushToken[…] o ExpoPushToken[…].',
      });
      return;
    }

    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
    if (deviceId.length < 1 || deviceId.length > 100) {
      res.status(400).json({ error: 'El identificador del dispositivo es obligatorio.' });
      return;
    }

    const plataforma = typeof body.plataforma === 'string' ? body.plataforma : '';
    if (!VALID_PLATFORMS.has(plataforma)) {
      res.status(400).json({ error: 'La plataforma debe ser «android», «ios» o «web».' });
      return;
    }

    let nombre: string | null = null;
    if (body.nombre !== undefined && body.nombre !== null && body.nombre !== '') {
      if (typeof body.nombre !== 'string' || body.nombre.trim().length > 100) {
        res.status(400).json({ error: 'El nombre del dispositivo no puede superar 100 caracteres.' });
        return;
      }
      nombre = body.nombre.trim();
    }

    const device = await upsertDeviceToken({
      userId: req.user!.id,
      expoPushToken,
      deviceId,
      plataforma: plataforma as DevicePlatform,
      nombre,
    });

    res.status(200).json({ device });
  } catch (err) {
    next(err);
  }
}

export async function unregisterDeviceHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawId = req.params.deviceId;
    const deviceId = typeof rawId === 'string' ? rawId.trim() : '';
    if (!deviceId || deviceId.length > 100) {
      res.status(400).json({ error: 'Identificador de dispositivo inválido.' });
      return;
    }

    await deleteDeviceByDeviceId(req.user!.id, deviceId);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
