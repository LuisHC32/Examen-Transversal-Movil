import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../config';
import { findUserById } from '../repository/usersRepository';

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autenticación requerida.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Autenticación requerida.' });
    return;
  }

  try {
    const payload = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    const sub = typeof payload === 'object' && payload !== null ? payload.sub : undefined;
    const userId = typeof sub === 'string' && /^[1-9]\d*$/.test(sub) ? Number(sub) : NaN;
    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(401).json({ error: 'Tu sesión expiró. Inicia sesión nuevamente.' });
      return;
    }

    const user = await findUserById(userId);
    if (!user) {
      res.status(401).json({ error: 'Tu sesión expiró. Inicia sesión nuevamente.' });
      return;
    }

    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Tu sesión expiró. Inicia sesión nuevamente.' });
  }
}
