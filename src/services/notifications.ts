import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { NOTIFICATION_MESSAGES } from '../constants/messages';
import { apiFetch } from './api';
import { cancelLocalReminderByDedupeKey } from './reminders';
import { generateUuidV4 } from './storage';

const DEVICE_ID_KEY = 'app:device-id';
const SHOWN_KEYS_STORAGE = 'app:notif-shown-keys';
const MAX_SHOWN_KEYS = 200;

const shownDedupeKeys = new Set<string>();
const presentedLocalKeys = new Set<string>();
const presentedBannerKeys = new Set<string>();
let shownKeysLoaded = false;

export interface TopNotificationBannerItem {
  id: string;
  titulo: string;
  cuerpo: string;
  tipo: 'recordatorio' | 'cambio_estado' | 'prueba';
  eventId: number | null;
  dedupeKey?: string;
}

type IncomingNotificationListener = (item: NotificationItem) => void;
type UnreadCountListener = (count: number) => void;
type BannerNotificationListener = (item: TopNotificationBannerItem) => void;

const incomingListeners = new Set<IncomingNotificationListener>();
const unreadCountListeners = new Set<UnreadCountListener>();
const bannerListeners = new Set<BannerNotificationListener>();

export function subscribeIncomingNotifications(
  listener: IncomingNotificationListener
): () => void {
  incomingListeners.add(listener);
  return () => {
    incomingListeners.delete(listener);
  };
}

export function emitIncomingNotification(item: NotificationItem): void {
  for (const listener of incomingListeners) {
    try {
      listener(item);
    } catch {
      // No propagar errores de suscriptores de UI
    }
  }
}

export function subscribeUnreadCountChanges(listener: UnreadCountListener): () => void {
  unreadCountListeners.add(listener);
  return () => {
    unreadCountListeners.delete(listener);
  };
}

export function emitUnreadCount(count: number): void {
  const safeCount = Math.max(0, count);
  for (const listener of unreadCountListeners) {
    try {
      listener(safeCount);
    } catch {
      // No propagar errores de suscriptores de UI
    }
  }
}

export function subscribeBannerNotifications(
  listener: BannerNotificationListener
): () => void {
  bannerListeners.add(listener);
  return () => {
    bannerListeners.delete(listener);
  };
}

export function emitBannerNotification(item: TopNotificationBannerItem): void {
  const key = item.dedupeKey || item.id;
  if (key && presentedBannerKeys.has(key)) {
    return;
  }
  if (key) {
    presentedBannerKeys.add(key);
    while (presentedBannerKeys.size > MAX_SHOWN_KEYS) {
      const first = presentedBannerKeys.values().next().value as string | undefined;
      if (!first) break;
      presentedBannerKeys.delete(first);
    }
  }
  for (const listener of bannerListeners) {
    try {
      listener(item);
    } catch {
      // No propagar errores de suscriptores de UI
    }
  }
}

export interface NotificationItem {
  id: number;
  userId: number;
  eventId: number | null;
  tipo: 'recordatorio' | 'cambio_estado' | 'prueba';
  titulo: string;
  cuerpo: string;
  dedupeKey: string;
  leida: boolean;
  pushEstado: 'pendiente' | 'enviada' | 'error' | 'diferida' | 'omitida';
  pushIntentos: number;
  createdAt: string;
}

export interface NotificationsListResponse {
  items: NotificationItem[];
  total: number;
  unreadCount: number;
  page: number;
  limit: number;
}

export interface PushRegistrationStatus {
  granted: boolean;
  registered: boolean;
  notice?: string;
}

async function ensureShownKeysLoaded(): Promise<void> {
  if (shownKeysLoaded) return;
  shownKeysLoaded = true;
  try {
    const raw = await AsyncStorage.getItem(SHOWN_KEYS_STORAGE);
    if (!raw) return;
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      for (const k of arr) {
        if (typeof k === 'string') shownDedupeKeys.add(k);
      }
    }
  } catch {
    // Ignorar datos corruptos
  }
}

async function rememberShownKey(key: string): Promise<void> {
  shownDedupeKeys.add(key);
  while (shownDedupeKeys.size > MAX_SHOWN_KEYS) {
    const first = shownDedupeKeys.values().next().value as string | undefined;
    if (!first) break;
    shownDedupeKeys.delete(first);
  }
  try {
    await AsyncStorage.setItem(SHOWN_KEYS_STORAGE, JSON.stringify(Array.from(shownDedupeKeys)));
  } catch {
    // No bloquear por persistencia de caché de dedupe
  }
}

export function resetShownDedupeKeysForTest(): void {
  shownDedupeKeys.clear();
  presentedLocalKeys.clear();
  presentedBannerKeys.clear();
  shownKeysLoaded = false;
}

function rememberPresentedLocalKey(key: string): void {
  presentedLocalKeys.add(key);
  while (presentedLocalKeys.size > MAX_SHOWN_KEYS) {
    const first = presentedLocalKeys.values().next().value as string | undefined;
    if (!first) break;
    presentedLocalKeys.delete(first);
  }
}

export async function presentLocalNotification(item: NotificationItem): Promise<boolean> {
  if (Platform.OS === 'web') return false;

  await ensureShownKeysLoaded();
  if (
    item.dedupeKey &&
    (presentedLocalKeys.has(item.dedupeKey) || shownDedupeKeys.has(item.dedupeKey))
  ) {
    return false;
  }

  try {
    const existing = await Notifications.getPermissionsAsync();
    let granted = existing.status === 'granted';
    if (!granted && item.tipo === 'prueba') {
      const requested = await Notifications.requestPermissionsAsync();
      granted = requested.status === 'granted';
    }
    if (!granted) {
      return false;
    }

    const channelsReady = await setupNotificationChannels();
    if (item.dedupeKey) {
      rememberPresentedLocalKey(item.dedupeKey);
    }

    const channelId = item.tipo === 'cambio_estado' ? 'cambios_estado' : 'recordatorios';
    const scheduledId = await Notifications.scheduleNotificationAsync({
      content: {
        title: item.titulo,
        body: item.cuerpo,
        sound: 'default',
        priority: Notifications.AndroidNotificationPriority?.MAX ?? 'max',
        data: {
          tipo: item.tipo,
          eventId: item.eventId,
          dedupeKey: item.dedupeKey,
        },
      },
      trigger: Platform.OS === 'android' && channelsReady ? { channelId } : null,
    });
    if (typeof __DEV__ !== 'undefined' && __DEV__ && process.env.NODE_ENV !== 'test') {
      console.log('[notifications] local presentada:', scheduledId, channelsReady ? channelId : 'fallback');
    }
    return true;
  } catch (err) {
    if (typeof __DEV__ !== 'undefined' && __DEV__ && process.env.NODE_ENV !== 'test') {
      console.warn('[notifications] Error al presentar notificación local:', err);
    }
    return false;
  }
}

export async function handleRealtimeNotificationCreated(
  item: NotificationItem
): Promise<void> {
  emitIncomingNotification(item);
  if (item.pushEstado === 'omitida' || item.pushEstado === 'diferida') {
    return;
  }
  emitBannerNotification({
    id: String(item.id),
    titulo: item.titulo,
    cuerpo: item.cuerpo,
    tipo: item.tipo,
    eventId: item.eventId,
    dedupeKey: item.dedupeKey,
  });
  await presentLocalNotification(item);
}

export async function handleIncomingNotificationDecision(
  notification: Notifications.Notification
): Promise<Notifications.NotificationBehavior> {
  await ensureShownKeysLoaded();

  const data = (notification.request?.content?.data ?? {}) as Record<string, unknown>;
  const dedupeKey = typeof data.dedupeKey === 'string' ? data.dedupeKey : null;

  if (dedupeKey) {
    if (shownDedupeKeys.has(dedupeKey)) {
      return {
        shouldShowBanner: false,
        shouldShowList: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
      };
    }
    await rememberShownKey(dedupeKey);
    // Cancelar el recordatorio local equivalente si llegó primero el push remoto
    await cancelLocalReminderByDedupeKey(dedupeKey).catch(() => undefined);
  }

  return {
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    priority: Notifications.AndroidNotificationPriority?.MAX ?? 'max',
  };
}

export function configureNotificationHandler(): void {
  Notifications.setNotificationHandler({
    handleNotification: handleIncomingNotificationDecision,
  });
}

export async function setupNotificationChannels(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;

  try {
    await Notifications.setNotificationChannelAsync('recordatorios', {
      name: 'Recordatorios de eventos',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      enableVibrate: true,
      showBadge: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility?.PUBLIC ?? 1,
    });

    await Notifications.setNotificationChannelAsync('cambios_estado', {
      name: 'Cambios de estado y horario',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      enableVibrate: true,
      showBadge: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility?.PUBLIC ?? 1,
    });
    return true;
  } catch (err) {
    if (typeof __DEV__ !== 'undefined' && __DEV__ && process.env.NODE_ENV !== 'test') {
      console.warn('[notifications] Canal Android no disponible, usando canal por defecto:', err);
    }
    return false;
  }
}

export async function getOrCreateDeviceId(): Promise<string> {
  const existing = await AsyncStorage.getItem(DEVICE_ID_KEY);
  if (existing) return existing;
  const created = `dev-${generateUuidV4()}`;
  await AsyncStorage.setItem(DEVICE_ID_KEY, created);
  return created;
}

function getCurrentPlatform(): 'android' | 'ios' | 'web' {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'web') return 'web';
  return 'android';
}

export async function registerForPushNotifications(): Promise<PushRegistrationStatus> {
  try {
    const existing = await Notifications.getPermissionsAsync();
    let granted = existing.status === 'granted';

    if (!granted) {
      const requested = await Notifications.requestPermissionsAsync();
      granted = requested.status === 'granted';
    }

    if (!granted) {
      return {
        granted: false,
        registered: false,
        notice: NOTIFICATION_MESSAGES.permissionDenied,
      };
    }

    await setupNotificationChannels();

    if (!Device.isDevice) {
      return {
        granted: true,
        registered: false,
        notice: NOTIFICATION_MESSAGES.localOnlyNotice,
      };
    }

    const projectId =
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas
        ?.projectId;

    if (!projectId) {
      return {
        granted: true,
        registered: false,
        notice: NOTIFICATION_MESSAGES.localOnlyNotice,
      };
    }

    const tokenRes = await Notifications.getExpoPushTokenAsync({ projectId });
    const expoPushToken = tokenRes.data;
    const deviceId = await getOrCreateDeviceId();

    await apiFetch('/devices', {
      method: 'POST',
      body: {
        expoPushToken,
        deviceId,
        plataforma: getCurrentPlatform(),
        nombre: Device.modelName ?? undefined,
      },
    });

    return { granted: true, registered: true };
  } catch {
    return {
      granted: true,
      registered: false,
      notice: NOTIFICATION_MESSAGES.localOnlyNotice,
    };
  }
}

export async function unregisterDevicePush(): Promise<void> {
  try {
    const deviceId = await AsyncStorage.getItem(DEVICE_ID_KEY);
    if (!deviceId) return;
    await apiFetch(`/devices/${encodeURIComponent(deviceId)}`, {
      method: 'DELETE',
    });
  } catch {
    // Si no hay conexión o ya fue eliminado, no bloquear cierre de sesión
  }
}

export function attachNotificationListeners(handlers: {
  onReceived?: (notification: Notifications.Notification) => void;
  onTapEvent?: (eventId: number) => void;
}): () => void {
  const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
    handlers.onReceived?.(notification);
  });

  const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
    const data = (response.notification?.request?.content?.data ?? {}) as Record<string, unknown>;
    const rawId = data.eventId;
    const eventId =
      typeof rawId === 'number'
        ? rawId
        : typeof rawId === 'string' && /^[1-9]\d*$/.test(rawId)
          ? Number(rawId)
          : null;
    if (eventId !== null) {
      handlers.onTapEvent?.(eventId);
    }
  });

  return () => {
    receivedSub?.remove?.();
    responseSub?.remove?.();
  };
}

export async function fetchNotificationsApi(opts?: {
  page?: number;
  limit?: number;
  soloNoLeidas?: boolean;
}): Promise<NotificationsListResponse> {
  const sp = new URLSearchParams();
  if (opts?.page) sp.set('page', String(opts.page));
  if (opts?.limit) sp.set('limit', String(opts.limit));
  if (opts?.soloNoLeidas) sp.set('soloNoLeidas', 'true');
  const qs = sp.toString();
  return apiFetch<NotificationsListResponse>(`/notifications${qs ? `?${qs}` : ''}`);
}

export async function markNotificationReadApi(id: number): Promise<NotificationItem> {
  const data = await apiFetch<{ notification: NotificationItem }>(`/notifications/${id}/read`, {
    method: 'PATCH',
  });
  return data.notification;
}

export async function markAllNotificationsReadApi(): Promise<{ marcadas: number }> {
  return apiFetch<{ marcadas: number }>('/notifications/read-all', { method: 'POST' });
}

export async function sendTestNotificationApi(): Promise<{
  notification: NotificationItem | null;
  enviada: boolean;
}> {
  return apiFetch('/notifications/test', { method: 'POST' });
}

export async function fetchEventRemindersApi(
  remoteEventId: number
): Promise<{ minutos: number[]; efectivos: number[]; personalizado: boolean }> {
  return apiFetch(`/events/${remoteEventId}/reminders`);
}

export async function updateEventRemindersApi(
  remoteEventId: number,
  minutos: number[]
): Promise<{ minutos: number[] }> {
  return apiFetch(`/events/${remoteEventId}/reminders`, {
    method: 'PUT',
    body: { minutos },
  });
}
