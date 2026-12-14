import { NextFunction, Request, Response } from 'express';

export function requirePremium(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Autenticación requerida.' });
    return;
  }

  if (req.user.plan !== 'premium') {
    res.status(403).json({
      error: 'Esta función es solo para el plan premium.',
      codigo: 'PREMIUM_REQUERIDO',
    });
    return;
  }

  next();
}
