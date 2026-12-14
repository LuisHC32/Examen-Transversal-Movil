import { pool } from '../db/pool';
import { listInterestedAttendeeIds } from '../repository/attendanceRepository';
import {
  getEventRemindersForUser,
  listPendingDeliveries,
  updateNotificationPushStatus,
} from '../repository/notificationsRepository';
import { getOrCreatePreferences } from '../repository/preferencesRepository';
import { findUserById } from '../repository/usersRepository';
import {
  deliverPushForNotification,
  dispatchNotification,
  isInQuietHours,
} from './notificationDispatcher';
import type { PushClient } from './push';

function formatLeadTime(minutes: number): string {
  if (minutes >= 1440 && minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? '24 horas' : `${days} días`;
  }
  if (minutes >= 60 && minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? '1 hora' : `${hours} horas`;
  }
  return `${minutes} minutos`;
}

export function buildReminderDedupeKey(
  eventId: number,
  minutos: number,
  startsAt: Date | string
): string {
  const ms = typeof startsAt === 'string' ? new Date(startsAt).getTime() : startsAt.getTime();
  const epochSec = Math.floor(ms / 1000);
  return `recordatorio:${eventId}:${minutos}:${epochSec}`;
}

export async function runReminderTick(opts?: {
  now?: Date;
  push?: PushClient;
}): Promise<{ creadas: number; enviadas: number }> {
  const now = opts?.now ?? new Date();
  const nowMs = now.getTime();
  let creadas = 0;
  let enviadas = 0;

  // 1. Eventos publicados o en curso que todavía no comienzan
  const upcoming = await pool.query<{
    id: number;
    owner_id: number;
    titulo: string;
    starts_at: Date;
    estado: string;
  }>(
    `SELECT id, owner_id, titulo, starts_at, estado
     FROM events
     WHERE deleted_at IS NULL
       AND estado IN ('publicado', 'en_curso')
       AND starts_at > $1`,
    [now.toISOString()]
  );

  for (const ev of upcoming.rows) {
    const attendeeIds = await listInterestedAttendeeIds(ev.id);
    const recipients = new Set<number>([ev.owner_id, ...attendeeIds]);
    const startsAtMs = ev.starts_at.getTime();

    for (const userId of recipients) {
      const user = await findUserById(userId);
      if (!user) continue;

      const [prefs, customReminders] = await Promise.all([
        getOrCreatePreferences(userId),
        getEventRemindersForUser(ev.id, userId),
      ]);

      const rawAntelaciones =
        customReminders && customReminders.length > 0
          ? customReminders
          : prefs.recordatoriosMin.length > 0
            ? prefs.recordatoriosMin
            : [60];

      const effective =
        user.plan === 'premium' ? rawAntelaciones.slice(0, 4) : rawAntelaciones.slice(0, 1);

      for (const minutos of effective) {
        const triggerMs = startsAtMs - minutos * 60 * 1000;
        // Ventana de gracia: starts_at - minutos <= now < starts_at
        if (triggerMs <= nowMs && nowMs < startsAtMs) {
          const dedupeKey = buildReminderDedupeKey(ev.id, minutos, ev.starts_at);
          const result = await dispatchNotification({
            userId,
            eventId: ev.id,
            tipo: 'recordatorio',
            titulo: `Recordatorio: ${ev.titulo}`,
            cuerpo: `Tu evento comienza en ${formatLeadTime(minutos)}.`,
            dedupeKey,
            now,
            push: opts?.push,
          });
          if (result.created) creadas += 1;
          if (result.sent) enviadas += 1;
        }
      }
    }
  }

  // 2. Procesar notificaciones diferidas (fin de silencio) y reintentos de error (< 3 intentos)
  const pendingDeliveries = await listPendingDeliveries();
  for (const notif of pendingDeliveries) {
    if (notif.pushEstado === 'diferida') {
      if (notif.eventId !== null) {
        const evRes = await pool.query<{ starts_at: Date; estado: string; deleted_at: Date | null }>(
          `SELECT starts_at, estado, deleted_at FROM events WHERE id = $1`,
          [notif.eventId]
        );
        const ev = evRes.rows[0];
        if (
          !ev ||
          ev.deleted_at !== null ||
          ev.estado === 'cancelado' ||
          ev.estado === 'finalizado' ||
          ev.starts_at.getTime() <= nowMs
        ) {
          await updateNotificationPushStatus(notif.id, 'omitida', false);
          continue;
        }
      }

      const prefs = await getOrCreatePreferences(notif.userId);
      if (!prefs.pushActivado) {
        await updateNotificationPushStatus(notif.id, 'omitida', false);
        continue;
      }

      if (isInQuietHours(now, prefs.silencioDesde, prefs.silencioHasta, prefs.zonaHoraria)) {
        continue;
      }

      const delivery = await deliverPushForNotification(notif, opts?.push);
      if (delivery.sent) enviadas += 1;
      continue;
    }

    if (notif.pushEstado === 'error' && notif.pushIntentos < 3) {
      const delivery = await deliverPushForNotification(notif, opts?.push);
      if (delivery.sent) enviadas += 1;
    }
  }

  return { creadas, enviadas };
}

type ExtraTickHook = () => Promise<void>;
const extraTickHooks: ExtraTickHook[] = [];

export function registerSchedulerHook(hook: ExtraTickHook): void {
  extraTickHooks.push(hook);
}

export function startReminderScheduler(intervalMs?: number): () => void {
  const configured = Number(process.env.REMINDER_TICK_MS || 60000);
  const period = intervalMs ?? (Number.isFinite(configured) && configured >= 1000 ? configured : 60000);

  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    (async () => {
      try {
        await runReminderTick();
        for (const hook of extraTickHooks) {
          await hook();
        }
      } catch {
        // No detener el planificador por un fallo puntual
      } finally {
        running = false;
      }
    })();
  }, period);
  timer.unref?.();

  return () => {
    clearInterval(timer);
  };
}
