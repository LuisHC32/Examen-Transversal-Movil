import type { UserPlan } from '../types/express';

export const MIN_REMINDER_MINUTES = 5;
export const MAX_REMINDER_MINUTES = 10080;
export const DEFAULT_REMINDER_MINUTES = 60;

export type ValidateReminderLeadTimesResult =
  | { ok: true; minutos: number[] }
  | { ok: false; status: 400; error: string }
  | { ok: false; status: 403; error: string; codigo: 'PREMIUM_REQUERIDO' };

export function pickClosestLeadTime(minutos: readonly number[]): number[] {
  if (minutos.length === 0) {
    return [DEFAULT_REMINDER_MINUTES];
  }
  let closest = minutos[0];
  for (let i = 1; i < minutos.length; i += 1) {
    if (minutos[i] < closest) {
      closest = minutos[i];
    }
  }
  return [closest];
}

export function getEffectiveLeadTimes(minutos: readonly number[], plan: UserPlan): number[] {
  const source = minutos.length > 0 ? minutos : [DEFAULT_REMINDER_MINUTES];
  if (plan === 'premium') {
    return [...source];
  }
  return pickClosestLeadTime(source);
}

export function validateReminderLeadTimes(
  raw: unknown,
  plan: UserPlan
): ValidateReminderLeadTimesResult {
  if (!Array.isArray(raw) || raw.length < 1) {
    return {
      ok: false,
      status: 400,
      error: 'Debes indicar al menos 1 antelación de recordatorio.',
    };
  }

  const seen = new Set<number>();
  const unique: number[] = [];
  for (const item of raw) {
    if (
      typeof item !== 'number' ||
      !Number.isInteger(item) ||
      item < MIN_REMINDER_MINUTES ||
      item > MAX_REMINDER_MINUTES
    ) {
      return {
        ok: false,
        status: 400,
        error: `Cada antelación debe ser un número entero entre ${MIN_REMINDER_MINUTES} y ${MAX_REMINDER_MINUTES} minutos.`,
      };
    }
    if (!seen.has(item)) {
      seen.add(item);
      unique.push(item);
    }
  }

  if (plan !== 'premium' && unique.length > 1) {
    return {
      ok: false,
      status: 403,
      error: 'Esta función es solo para el plan premium.',
      codigo: 'PREMIUM_REQUERIDO',
    };
  }

  return { ok: true, minutos: unique };
}
