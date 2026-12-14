import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import {
  attachNotificationListeners,
  configureNotificationHandler,
  handleIncomingNotificationDecision,
  registerForPushNotifications,
  resetShownDedupeKeysForTest,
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
});
