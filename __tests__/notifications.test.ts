import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import {
  attachNotificationListeners,
  configureNotificationHandler,
  handleIncomingNotificationDecision,
  handleRealtimeNotificationCreated,
  NotificationItem,
  presentLocalNotification,
  registerForPushNotifications,
  resetShownDedupeKeysForTest,
  subscribeIncomingNotifications,
  unregisterDevicePush,
} from '../src/services/notifications';
import { clearSession, saveSession } from '../src/services/session';

describe('Notificaciones push en la app (notifications.ts)', () => {
  const originalFetch = global.fetch;
  const originalOs = Platform.OS;

  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    await clearSession();
    resetShownDedupeKeysForTest();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    (Device as { isDevice: boolean }).isDevice = true;
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      status: 'granted',
      granted: true,
    });
    (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValue({
      status: 'granted',
      granted: true,
    });
    (Notifications.getExpoPushTokenAsync as jest.Mock).mockResolvedValue({
      data: 'ExponentPushToken[app-token-1]',
    });

    await saveSession('jwt-1', { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'free' });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('crea canales de Android, obtiene token con projectId, registra en POST /devices y desregistra al salir', async () => {
    const calls: Array<{ url: string; method?: string; body?: string }> = [];
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method, body: init?.body ? String(init.body) : undefined });
      return {
        ok: true,
        status: init?.method === 'DELETE' ? 204 : 200,
        headers: { get: () => 'application/json' },
        text: async () => (init?.method === 'DELETE' ? '' : JSON.stringify({ device: { id: 1 } })),
      };
    }) as unknown as typeof fetch;

    const reg = await registerForPushNotifications();
    expect(reg).toEqual({ granted: true, registered: true });
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
      'recordatorios',
      expect.any(Object)
    );
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
      'cambios_estado',
      expect.any(Object)
    );
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({
      projectId: 'test-eas-project-id',
    });

    expect(calls[0].method).toBe('POST');
    expect(calls[0].url).toContain('/devices');
    expect(JSON.parse(calls[0].body ?? '{}').expoPushToken).toBe('ExponentPushToken[app-token-1]');

    await unregisterDevicePush();
    expect(calls[1].method).toBe('DELETE');
    expect(calls[1].url).toContain('/devices/');
  });

  it('maneja permiso denegado y dispositivo no físico sin lanzar error', async () => {
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      status: 'denied',
      granted: false,
    });
    (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      status: 'denied',
      granted: false,
    });

    const denied = await registerForPushNotifications();
    expect(denied.granted).toBe(false);
    expect(denied.registered).toBe(false);
    expect(denied.notice).toContain('ajustes');

    (Device as { isDevice: boolean }).isDevice = false;
    const sim = await registerForPushNotifications();
    expect(sim.granted).toBe(true);
    expect(sim.registered).toBe(false);
  });

  it('ignora notificaciones duplicadas por dedupeKey en el handler y navega al evento al tocarlas', async () => {
    configureNotificationHandler();
    expect(Notifications.setNotificationHandler).toHaveBeenCalledTimes(1);

    const fakeNotif = {
      request: {
        content: {
          title: 'Recordatorio',
          body: 'En 1 hora',
          data: { tipo: 'recordatorio', eventId: 42, dedupeKey: 'recordatorio:42:60:1797790000' },
        },
      },
    } as unknown as Notifications.Notification;

    const first = await handleIncomingNotificationDecision(fakeNotif);
    expect(first.shouldShowBanner).toBe(true);

    const duplicate = await handleIncomingNotificationDecision(fakeNotif);
    expect(duplicate.shouldShowBanner).toBe(false);
    expect(duplicate.shouldPlaySound).toBe(false);

    // Al tocar la notificación navega al evento 42
    let capturedResponseListener: ((resp: unknown) => void) | null = null;
    (Notifications.addNotificationResponseReceivedListener as jest.Mock).mockImplementationOnce(
      (cb) => {
        capturedResponseListener = cb;
        return { remove: jest.fn() };
      }
    );

    const onTapEvent = jest.fn();
    const cleanup = attachNotificationListeners({ onTapEvent });
    capturedResponseListener!({ notification: fakeNotif });
    expect(onTapEvent).toHaveBeenCalledWith(42);
    cleanup();
  });

  it('muestra notificación local inmediata en Android sin duplicar por dedupeKey y respeta diferida/omitida', async () => {
    const received: NotificationItem[] = [];
    const unsub = subscribeIncomingNotifications((item) => received.push(item));

    const reminder: NotificationItem = {
      id: 77,
      userId: 1,
      eventId: 10,
      tipo: 'recordatorio',
      titulo: 'Recordatorio: Charla',
      cuerpo: 'Tu evento comienza en 1 hora.',
      dedupeKey: 'recordatorio:10:60:1797790000',
      leida: false,
      pushEstado: 'pendiente',
      pushIntentos: 0,
      createdAt: new Date().toISOString(),
    };

    await handleRealtimeNotificationCreated(reminder);
    expect(received).toHaveLength(1);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({
          title: 'Recordatorio: Charla',
          body: 'Tu evento comienza en 1 hora.',
        }),
        trigger: { channelId: 'recordatorios' },
      })
    );

    // Segunda entrega del mismo dedupeKey no vuelve a disparar notificación local
    const secondShown = await presentLocalNotification(reminder);
    expect(secondShown).toBe(false);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);

    // Notificación diferida (horas de silencio) actualiza lista pero no dispara sonido/banner
    await handleRealtimeNotificationCreated({
      ...reminder,
      id: 78,
      dedupeKey: 'recordatorio:11:60:1797790000',
      pushEstado: 'diferida',
    });
    expect(received).toHaveLength(2);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);

    unsub();
  });
});
