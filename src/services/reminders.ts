import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import type { LocalEvent } from '../types/Event';
import type { UserPlan, UserPreferences } from '../types/Preferences';
import { getActiveUser, storageKey } from './session';

type StoredReminderMap = Record<string, string>;

function parseHhMm(hhmm: string): number {
  const [h, m] = hhmm.split(':');
  return Number(h) * 60 + Number(m);
}

function getLocalMinutes(date: Date, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    return hour * 60 + minute;
  } catch {
    return date.getUTCHours() * 60 + date.getUTCMinutes();
  }
}

export function isDateInQuietHours(
  date: Date,
  silencioDesde: string | null,
  silencioHasta: string | null,
  timeZone: string
): boolean {
  if (!silencioDesde || !silencioHasta) return false;
  const start = parseHhMm(silencioDesde);
  const end = parseHhMm(silencioHasta);
  if (start === end) return false;

  const current = getLocalMinutes(date, timeZone);
  if (start < end) {
    return current >= start && current < end;
  }
  return current >= start || current < end;
}

export function buildLocalReminderDedupeKey(
  eventIdOrRemoteId: number | string,
  minutos: number,
  startsAtIso: string
): string {
  const epochSec = Math.floor(new Date(startsAtIso).getTime() / 1000);
  return `recordatorio:${eventIdOrRemoteId}:${minutos}:${epochSec}`;
}

function formatLeadTimeLabel(minutos: number): string {
  if (minutos >= 1440 && minutos % 1440 === 0) {
    const days = minutos / 1440;
    return days === 1 ? '24 horas' : `${days} días`;
  }
  if (minutos >= 60 && minutos % 60 === 0) {
    const hours = minutos / 60;
    return hours === 1 ? '1 hora' : `${hours} horas`;
  }
  return `${minutos} minutos`;
}

async function loadStoredReminders(): Promise<StoredReminderMap> {
  if (!getActiveUser()) return {};
  try {
    const raw = await AsyncStorage.getItem(storageKey('reminders'));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as StoredReminderMap) : {};
  } catch {
    return {};
  }
}

async function saveStoredReminders(map: StoredReminderMap): Promise<void> {
  if (!getActiveUser()) return;
  await AsyncStorage.setItem(storageKey('reminders'), JSON.stringify(map));
}

export async function cancelAllLocalReminders(): Promise<void> {
  const stored = await loadStoredReminders();
  const ids = Object.values(stored);
  for (const notifId of ids) {
    try {
      await Notifications.cancelScheduledNotificationAsync(notifId);
    } catch {
      // Ignorar si ya venció o no existe
    }
  }
  if (getActiveUser()) {
    await AsyncStorage.removeItem(storageKey('reminders'));
  }
}

export async function cancelLocalReminderByDedupeKey(dedupeKey: string): Promise<void> {
  if (!getActiveUser()) return;
  const stored = await loadStoredReminders();
  const notifId = stored[dedupeKey];
  if (!notifId) return;

  try {
    await Notifications.cancelScheduledNotificationAsync(notifId);
  } catch {
    // Ignorar
  }
  delete stored[dedupeKey];
  await saveStoredReminders(stored);
}

export async function rescheduleLocalReminders(opts: {
  events: LocalEvent[];
  preferences: UserPreferences;
  plan: UserPlan;
  perEventMinutes?: Record<string, number[]>;
  now?: Date;
}): Promise<{ scheduled: number; keys: string[] }> {
  const user = getActiveUser();
  if (!user) {
    return { scheduled: 0, keys: [] };
  }

  await cancelAllLocalReminders();

  if (!opts.preferences.pushActivado || !opts.preferences.canalRecordatorios) {
    return { scheduled: 0, keys: [] };
  }

  const now = opts.now ?? new Date();
  const nowMs = now.getTime();
  const nextMap: StoredReminderMap = {};
  const scheduledKeys: string[] = [];

  for (const ev of opts.events) {
    if (ev.estado !== 'publicado' && ev.estado !== 'en_curso') {
      continue;
    }

    const isOwner = ev.ownerId === user.id;
    const isInterested = ev.miAsistencia === 'asistire' || ev.miAsistencia === 'quizas';
    if (!isOwner && !isInterested) {
      continue;
    }

    const startMs = new Date(ev.startsAt).getTime();
    if (Number.isNaN(startMs) || startMs <= nowMs) {
      continue;
    }

    const custom =
      opts.perEventMinutes?.[ev.id] ??
      (ev.remoteId ? opts.perEventMinutes?.[String(ev.remoteId)] : undefined);

    const rawAntelaciones =
      custom && custom.length > 0
        ? custom
        : opts.preferences.recordatoriosMin.length > 0
          ? opts.preferences.recordatoriosMin
          : [60];

    const effective =
      opts.plan === 'premium' ? rawAntelaciones.slice(0, 4) : rawAntelaciones.slice(0, 1);

    for (const minutos of effective) {
      const triggerMs = startMs - minutos * 60 * 1000;
      if (triggerMs <= nowMs) {
        continue;
      }

      const triggerDate = new Date(triggerMs);
      if (
        isDateInQuietHours(
          triggerDate,
          opts.preferences.silencioDesde,
          opts.preferences.silencioHasta,
          opts.preferences.zonaHoraria
        )
      ) {
        continue;
      }

      const keyId = ev.remoteId ?? ev.id;
      const dedupeKey = buildLocalReminderDedupeKey(keyId, minutos, ev.startsAt);

      try {
        const scheduledId = await Notifications.scheduleNotificationAsync({
          content: {
            title: `Recordatorio: ${ev.titulo}`,
            body: `Tu evento comienza en ${formatLeadTimeLabel(minutos)}.`,
            sound: 'default',
            data: {
              tipo: 'recordatorio',
              eventId: ev.remoteId ?? ev.id,
              dedupeKey,
            },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: triggerDate,
            channelId: 'recordatorios',
          },
        });
        nextMap[dedupeKey] = scheduledId;
        scheduledKeys.push(dedupeKey);
      } catch {
        // En web o entornos sin programación nativa, continuar sin fallar
      }
    }
  }

  await saveStoredReminders(nextMap);
  return { scheduled: scheduledKeys.length, keys: scheduledKeys };
}
