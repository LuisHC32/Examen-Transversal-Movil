import { pool } from '../db/pool';
import { listInterestedAttendeeIds } from '../repository/attendanceRepository';
import {
  findExistingDedupeKeys,
  getEventRemindersForUser,
  insertNotificationIfNew,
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
import { getEffectiveLeadTimes } from './reminderLeadTimes';

interface LocalDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function getLocalDateParts(date: Date, timeZone: string): LocalDateParts {
  let tz = timeZone || 'America/Santiago';
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
  } catch {
    tz = 'America/Santiago';
  }
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour') % 24,
    minute: get('minute'),
  };
}

export function formatReminderRemainingText(
  startsAt: Date | string,
  now: Date,
  timeZone = 'America/Santiago'
): string {
  const startDate = typeof startsAt === 'string' ? new Date(startsAt) : startsAt;
  const remainingMs = Math.max(0, startDate.getTime() - now.getTime());
  const remainingMin = Math.max(1, Math.round(remainingMs / 60000));

  if (remainingMin < 60) {
    return remainingMin === 1 ? 'en 1 minuto' : `en ${remainingMin} minutos`;
  }

  const nowParts = getLocalDateParts(now, timeZone);
  const startParts = getLocalDateParts(startDate, timeZone);
  const nowDayUtc = Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day);
  const startDayUtc = Date.UTC(startParts.year, startParts.month - 1, startParts.day);
  const diffDays = Math.round((startDayUtc - nowDayUtc) / (24 * 60 * 60 * 1000));

  if (diffDays <= 0 || remainingMin < 6 * 60) {
    const hours = Math.max(1, Math.round(remainingMin / 60));
    return hours === 1 ? 'en 1 hora' : `en ${hours} horas`;
  }

  const pad = (n: number) => String(n).padStart(2, '0');
  const hhmm = `${pad(startParts.hour)}:${pad(startParts.minute)}`;
  if (diffDays === 1) {
    return `mañana a las ${hhmm}`;
  }

  return `el ${pad(startParts.day)}-${pad(startParts.month)} a las ${hhmm}`;
}

export function buildReminderBody(
  startsAt: Date | string,
  now: Date,
  timeZone = 'America/Santiago'
): string {
  return `Tu evento comienza ${formatReminderRemainingText(startsAt, now, timeZone)}.`;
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

  // 1. Eventos publicados o en curso que todavía no comienzan (excluye borrador, suspendido, cancelado y finalizado)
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

      if (!prefs.canalRecordatorios) continue;

      const rawAntelaciones =
        customReminders && customReminders.length > 0
          ? customReminders
          : prefs.recordatoriosMin.length > 0
            ? prefs.recordatoriosMin
            : [60];

      const effective = getEffectiveLeadTimes(rawAntelaciones, user.plan);

      // Antelaciones dentro de la ventana de gracia: starts_at - minutos <= now < starts_at
      const dueMinutes = effective.filter((minutos) => {
        const triggerMs = startsAtMs - minutos * 60 * 1000;
        return triggerMs <= nowMs && nowMs < startsAtMs;
      });
      if (dueMinutes.length === 0) continue;

      const dueEntries = dueMinutes
        .map((minutos) => ({
          minutos,
          dedupeKey: buildReminderDedupeKey(ev.id, minutos, ev.starts_at),
        }))
        .sort((a, b) => a.minutos - b.minutos);

      const existingKeys = await findExistingDedupeKeys(
        userId,
        dueEntries.map((d) => d.dedupeKey)
      );
      const pendingDue = dueEntries.filter((d) => !existingKeys.has(d.dedupeKey));
      if (pendingDue.length === 0) continue;

      const [closest, ...superseded] = pendingDue;
      const titulo = `Recordatorio: ${ev.titulo}`;
      const cuerpo = buildReminderBody(ev.starts_at, now, prefs.zonaHoraria);

      // Si hay varias antelaciones vencidas a la vez, marcar las menos cercanas como omitidas para no enviarlas después
      for (const skipped of superseded) {
        await insertNotificationIfNew({
          userId,
          eventId: ev.id,
          tipo: 'recordatorio',
          titulo,
          cuerpo,
          dedupeKey: skipped.dedupeKey,
          pushEstado: 'omitida',
          leida: true,
        });
      }

      const result = await dispatchNotification({
        userId,
        eventId: ev.id,
        tipo: 'recordatorio',
        titulo,
        cuerpo,
        dedupeKey: closest.dedupeKey,
        now,
        push: opts?.push,
      });
      if (result.created) creadas += 1;
      if (result.sent) enviadas += 1;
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
          ev.estado === 'borrador' ||
          ev.estado === 'suspendido' ||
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
