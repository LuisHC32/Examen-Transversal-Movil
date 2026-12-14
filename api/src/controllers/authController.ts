import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';
import { getJwtExpiresIn, getJwtSecret } from '../config';
import {
  createUser,
  findUserByEmailWithHash,
  updateUserPassword,
} from '../repository/usersRepository';
import {
  createPasswordReset,
  findLatestActiveReset,
  markResetUsed,
  recordFailedAttempt,
} from '../repository/passwordResetsRepository';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESET_CODE_RE = /^\d{6}$/;

type ResetCodeGenerator = () => string;
let customResetCodeGenerator: ResetCodeGenerator | null = null;

export function setResetCodeGeneratorForTest(fn: ResetCodeGenerator | null): void {
  customResetCodeGenerator = fn;
}

function generateResetCode(): string {
  if (customResetCodeGenerator) {
    return customResetCodeGenerator();
  }
  return String(crypto.randomInt(100000, 1000000));
}

function signToken(userId: number): string {
  const options: jwt.SignOptions = {
    algorithm: 'HS256',
    expiresIn: getJwtExpiresIn() as jwt.SignOptions['expiresIn'],
  };
  return jwt.sign({ sub: String(userId) }, getJwtSecret(), options);
}

function readNombre(value: unknown): { value: string } | { error: string } {
  if (typeof value !== 'string') {
    return { error: 'El nombre es obligatorio.' };
  }
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 80) {
    return { error: 'El nombre debe tener entre 1 y 80 caracteres.' };
  }
  return { value: trimmed };
}

function readEmail(value: unknown): { value: string } | { error: string } {
  if (typeof value !== 'string') {
    return { error: 'Ingresa un correo electrónico válido.' };
  }
  const trimmed = value.trim().toLowerCase();
  if (trimmed.length === 0 || trimmed.length > 160 || !EMAIL_RE.test(trimmed)) {
    return { error: 'Ingresa un correo electrónico válido.' };
  }
  return { value: trimmed };
}

function readPassword(value: unknown): { value: string } | { error: string } {
  if (typeof value !== 'string') {
    return { error: 'La contraseña es obligatoria.' };
  }
  if (value.length < 8) {
    return { error: 'La contraseña debe tener al menos 8 caracteres.' };
  }
  if (value.length > 128) {
    return { error: 'La contraseña no puede superar los 128 caracteres.' };
  }
  return { value };
}

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const nombreRes = readNombre(body.nombre);
    if ('error' in nombreRes) {
      res.status(400).json({ error: nombreRes.error });
      return;
    }
    const emailRes = readEmail(body.email);
    if ('error' in emailRes) {
      res.status(400).json({ error: emailRes.error });
      return;
    }
    const passwordRes = readPassword(body.password);
    if ('error' in passwordRes) {
      res.status(400).json({ error: passwordRes.error });
      return;
    }

    const existing = await findUserByEmailWithHash(emailRes.value);
    if (existing) {
      res.status(409).json({ error: 'Ya existe una cuenta con ese correo electrónico.' });
      return;
    }

    const passwordHash = await bcrypt.hash(passwordRes.value, 10);
    const user = await createUser({
      nombre: nombreRes.value,
      email: emailRes.value,
      passwordHash,
    });
    const token = signToken(user.id);
    res.status(201).json({ token, user });
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr?.code === '23505') {
      res.status(409).json({ error: 'Ya existe una cuenta con ese correo electrónico.' });
      return;
    }
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Debes ingresar tu correo y contraseña.' });
      return;
    }

    const userWithHash = await findUserByEmailWithHash(email);
    if (!userWithHash) {
      res.status(401).json({ error: 'Email o contraseña incorrectos' });
      return;
    }

    const matches = await bcrypt.compare(password, userWithHash.passwordHash);
    if (!matches) {
      res.status(401).json({ error: 'Email o contraseña incorrectos' });
      return;
    }

    const { passwordHash: _ignored, ...user } = userWithHash;
    const token = signToken(user.id);
    res.status(200).json({ token, user });
  } catch (err) {
    next(err);
  }
}

export async function me(req: Request, res: Response): Promise<void> {
  res.status(200).json({ user: req.user });
}

export async function forgotPassword(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const emailRes = readEmail(body.email);
    if ('error' in emailRes) {
      res.status(400).json({ error: emailRes.error });
      return;
    }

    const user = await findUserByEmailWithHash(emailRes.value);
    if (user) {
      const code = generateResetCode();
      const codeHash = await bcrypt.hash(code, 10);
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
      await createPasswordReset(user.id, codeHash, expiresAt);

      if (process.env.NODE_ENV === 'development') {
        console.info(`[Recuperación] Código temporal generado (expira en 15 min): ${code}`);
      }
    }

    res.status(200).json({
      message: 'Si el correo está registrado, recibirás un código de recuperación.',
    });
  } catch (err) {
    next(err);
  }
}

export async function resetPassword(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const emailRes = readEmail(body.email);
    if ('error' in emailRes) {
      res.status(400).json({ error: emailRes.error });
      return;
    }

    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!RESET_CODE_RE.test(code)) {
      res.status(400).json({ error: 'El código debe tener 6 dígitos.' });
      return;
    }

    const passwordRes = readPassword(body.newPassword);
    if ('error' in passwordRes) {
      res.status(400).json({ error: passwordRes.error });
      return;
    }

    const user = await findUserByEmailWithHash(emailRes.value);
    if (!user) {
      res.status(400).json({ error: 'Código inválido o expirado.' });
      return;
    }

    const activeReset = await findLatestActiveReset(user.id);
    if (!activeReset || activeReset.used || activeReset.attempts >= 5) {
      res.status(400).json({ error: 'Código inválido o expirado.' });
      return;
    }

    if (activeReset.expiresAt.getTime() < Date.now()) {
      await markResetUsed(activeReset.id);
      res.status(400).json({ error: 'Código inválido o expirado.' });
      return;
    }

    const valid = await bcrypt.compare(code, activeReset.codeHash);
    if (!valid) {
      await recordFailedAttempt(activeReset.id);
      res.status(400).json({ error: 'Código inválido o expirado.' });
      return;
    }

    const newHash = await bcrypt.hash(passwordRes.value, 10);
    await markResetUsed(activeReset.id);
    await updateUserPassword(user.id, newHash);

    res.status(200).json({ message: 'Contraseña actualizada correctamente.' });
  } catch (err) {
    next(err);
  }
}
