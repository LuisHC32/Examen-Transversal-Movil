import { listInterestedAttendeeIds } from '../repository/attendanceRepository';
import {
  deleteDeviceByToken,
  listUserDeviceTokens,
} from '../repository/devicesRepository';
import type { EventRecord } from '../repository/eventsRepository';
import {
  insertNotificationIfNew,
  NotificationPushStatus,
  NotificationRecord,
  NotificationType,
  updateNotificationPushStatus,
} from '../repository/notificationsRepository';
import { getOrCreatePreferences } from '../repository/preferencesRepository';
import { getPushClient, PushChannelId, PushClient, PushMessage } from './push';
import { realtimeHub } from './realtime/hub';

function parseHhMmToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  return Number(hStr) * 60 + Number(mStr);
}

function getLocalMinutesOfDay(date: Date, timeZone: string): number {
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

export function isInQuietHours(
  now: Date,
  silencioDesde: string | null,
  silencioHasta: string | null,
  timeZone: string
): boolean {
  if (!silencioDesde || !silencioHasta) {
    return false;
  }
  const start = parseHhMmToMinutes(silencioDesde);
  const end = parseHhMmToMinutes(silencioHasta);
  if (start === end) return false;

  const current = getLocalMinutesOfDay(now, timeZone);
  if (start < end) {
    return current >= start && current < end;
  }
  // Rango que cruza la medianoche (ej. 22:00 a 07:00)
  return current >= start || current < end;
}

export function getChannelForType(tipo: NotificationType): PushChannelId {
  return tipo === 'cambio_estado' ? 'cambios_estado' : 'recordatorios';
}

export async function deliverPushForNotification(
  notification: NotificationRecord,
  pushClient?: PushClient
): Promise<{ sent: boolean; status: NotificationPushStatus }> {
  const tokens = await listUserDeviceTokens(notification.userId);
  if (tokens.length === 0) {
    await updateNotificationPushStatus(notification.id, 'omitida', false);
    return { sent: false, status: 'omitida' };
  }

  const client = pushClient ?? getPushClient();
  const channelId = getChannelForType(notification.tipo);
  const messages: PushMessage[] = tokens.map((t) => ({
    to: t.expoPushToken,
    title: notification.titulo,
    body: notification.cuerpo,
    data: {
      tipo: notification.tipo,
      eventId: notification.eventId,
      dedupeKey: notification.dedupeKey,
    },
    channelId,
    sound: 'default',
  }));

  try {
    const res = await client.send(messages);

    for (const badToken of res.unregisteredTokens) {
      await deleteDeviceByToken(badToken);
    }

    if (res.sentCount > 0) {
      await updateNotificationPushStatus(notification.id, 'enviada', true);
      return { sent: true, status: 'enviada' };
    }

    if (res.failedTokens.length > 0) {
      await updateNotificationPushStatus(notification.id, 'error', true);
      return { sent: false, status: 'error' };
    }

    await updateNotificationPushStatus(notification.id, 'omitida', true);
    return { sent: false, status: 'omitida' };
  } catch {
    await updateNotificationPushStatus(notification.id, 'error', true);
    return { sent: false, status: 'error' };
  }
}

export async function dispatchNotification(input: {
  userId: number;
  eventId: number | null;
  tipo: NotificationType;
  titulo: string;
  cuerpo: string;
  dedupeKey: string;
  now?: Date;
  push?: PushClient;
  ignorePreferences?: boolean;
}): Promise<{ created: boolean; sent: boolean; notification: NotificationRecord | null }> {
  const now = input.now ?? new Date();
  const prefs = await getOrCreatePreferences(input.userId);

  if (!input.ignorePreferences) {
    if (input.tipo === 'recordatorio' && !prefs.canalRecordatorios) {
      return { created: false, sent: false, notification: null };
    }
    if (input.tipo === 'cambio_estado' && !prefs.canalCambiosEstado) {
      return { created: false, sent: false, notification: null };
    }
  }

  let initialStatus: NotificationPushStatus = 'pendiente';
  if (!input.ignorePreferences) {
    if (!prefs.pushActivado) {
      initialStatus = 'omitida';
    } else if (
      input.tipo !== 'prueba' &&
      isInQuietHours(now, prefs.silencioDesde, prefs.silencioHasta, prefs.zonaHoraria)
    ) {
      initialStatus = 'diferida';
    }
  }

  const created = await insertNotificationIfNew({
    userId: input.userId,
    eventId: input.eventId,
    tipo: input.tipo,
    titulo: input.titulo,
    cuerpo: input.cuerpo,
    dedupeKey: input.dedupeKey,
    pushEstado: initialStatus,
  });

  if (!created) {
    return { created: false, sent: false, notification: null };
  }

  realtimeHub.publishToUser(input.userId, 'notification.created', { notification: created });

  if (initialStatus !== 'pendiente') {
    return { created: true, sent: false, notification: created };
  }

  const delivery = await deliverPushForNotification(created, input.push);
  return {
    created: true,
    sent: delivery.sent,
    notification: { ...created, pushEstado: delivery.status },
  };
}

const STATUS_LABELS: Record<string, string> = {
  borrador: 'Borrador',
  publicado: 'Publicado',
  en_curso: 'En curso',
  cancelado: 'Cancelado',
  finalizado: 'Finalizado',
};

export async function notifyEventStatusChange(
  event: EventRecord,
  actorId: number,
  opts?: { now?: Date; push?: PushClient }
): Promise<void> {
  const attendees = await listInterestedAttendeeIds(event.id);
  const recipients = new Set<number>([event.ownerId, ...attendees]);
  recipients.delete(actorId);

  const label = STATUS_LABELS[event.estado] ?? event.estado;
  const titulo = `Estado actualizado: ${event.titulo}`;
  const cuerpo = `El evento ahora está «${label}».`;
  const dedupeKey = `cambio_estado:${event.id}:${event.estado}:v${event.version}`;

  for (const userId of recipients) {
    await dispatchNotification({
      userId,
      eventId: event.id,
      tipo: 'cambio_estado',
      titulo,
      cuerpo,
      dedupeKey,
      now: opts?.now,
      push: opts?.push,
    });
  }
}

export async function notifyEventScheduleChange(
  event: EventRecord,
  actorId: number,
  opts?: { now?: Date; push?: PushClient }
): Promise<void> {
  const attendees = await listInterestedAttendeeIds(event.id);
  const recipients = new Set<number>([event.ownerId, ...attendees]);
  recipients.delete(actorId);

  const epochSec = Math.floor(new Date(event.startsAt).getTime() / 1000);
  const titulo = `Horario actualizado: ${event.titulo}`;
  const cuerpo = 'Se modificó la fecha u hora de este evento. Revisa el nuevo horario.';
  const dedupeKey = `cambio_horario:${event.id}:${epochSec}:v${event.version}`;

  for (const userId of recipients) {
    await dispatchNotification({
      userId,
      eventId: event.id,
      tipo: 'cambio_estado',
      titulo,
      cuerpo,
      dedupeKey,
      now: opts?.now,
      push: opts?.push,
    });
  }
}
