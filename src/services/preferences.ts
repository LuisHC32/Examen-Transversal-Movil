import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiFetch } from './api';
import { isOnline } from './network';
import { getActiveUser, storageKey } from './session';
import { DEFAULT_PREFERENCES, TextScale, UserPreferences } from '../types/Preferences';

const VALID_SCALES: ReadonlySet<string> = new Set(['normal', 'grande', 'muy_grande']);

function sanitizePreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PREFERENCES };
  }
  const obj = raw as Record<string, unknown>;
  const reminders = Array.isArray(obj.recordatoriosMin)
    ? obj.recordatoriosMin.filter(
        (n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 5 && n <= 10080
      )
    : DEFAULT_PREFERENCES.recordatoriosMin;

  return {
    pushActivado:
      typeof obj.pushActivado === 'boolean' ? obj.pushActivado : DEFAULT_PREFERENCES.pushActivado,
    canalRecordatorios:
      typeof obj.canalRecordatorios === 'boolean'
        ? obj.canalRecordatorios
        : DEFAULT_PREFERENCES.canalRecordatorios,
    canalCambiosEstado:
      typeof obj.canalCambiosEstado === 'boolean'
        ? obj.canalCambiosEstado
        : DEFAULT_PREFERENCES.canalCambiosEstado,
    recordatoriosMin: reminders.length > 0 ? reminders : [...DEFAULT_PREFERENCES.recordatoriosMin],
    silencioDesde: typeof obj.silencioDesde === 'string' ? obj.silencioDesde : null,
    silencioHasta: typeof obj.silencioHasta === 'string' ? obj.silencioHasta : null,
    zonaHoraria:
      typeof obj.zonaHoraria === 'string' && obj.zonaHoraria.trim().length > 0
        ? obj.zonaHoraria
        : DEFAULT_PREFERENCES.zonaHoraria,
    altoContraste:
      typeof obj.altoContraste === 'boolean'
        ? obj.altoContraste
        : DEFAULT_PREFERENCES.altoContraste,
    escalaTexto:
      typeof obj.escalaTexto === 'string' && VALID_SCALES.has(obj.escalaTexto)
        ? (obj.escalaTexto as TextScale)
        : DEFAULT_PREFERENCES.escalaTexto,
    reducirMovimiento:
      typeof obj.reducirMovimiento === 'boolean'
        ? obj.reducirMovimiento
        : DEFAULT_PREFERENCES.reducirMovimiento,
    atajosTeclado:
      typeof obj.atajosTeclado === 'boolean'
        ? obj.atajosTeclado
        : DEFAULT_PREFERENCES.atajosTeclado,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

export async function loadLocalPreferences(): Promise<UserPreferences> {
  if (!getActiveUser()) {
    return { ...DEFAULT_PREFERENCES };
  }
  try {
    const raw = await AsyncStorage.getItem(storageKey('prefs'));
    if (!raw) return { ...DEFAULT_PREFERENCES };
    return sanitizePreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export async function saveLocalPreferences(prefs: UserPreferences): Promise<void> {
  if (!getActiveUser()) return;
  await AsyncStorage.setItem(storageKey('prefs'), JSON.stringify(prefs));
}

export async function fetchAndCachePreferences(): Promise<UserPreferences> {
  const local = await loadLocalPreferences();
  if (!getActiveUser() || !isOnline()) {
    return local;
  }
  try {
    const res = await apiFetch<{ preferencias: UserPreferences }>('/users/me/preferences');
    const clean = sanitizePreferences(res.preferencias);
    await saveLocalPreferences(clean);
    return clean;
  } catch {
    return local;
  }
}

export async function savePreferences(
  patch: Partial<Omit<UserPreferences, 'updatedAt'>>
): Promise<UserPreferences> {
  const current = await loadLocalPreferences();
  const merged = sanitizePreferences({ ...current, ...patch });
  await saveLocalPreferences(merged);

  if (getActiveUser() && isOnline()) {
    try {
      const res = await apiFetch<{ preferencias: UserPreferences }>('/users/me/preferences', {
        method: 'PATCH',
        body: patch,
      });
      const remote = sanitizePreferences(res.preferencias);
      await saveLocalPreferences(remote);
      return remote;
    } catch {
      return merged;
    }
  }

  return merged;
}
