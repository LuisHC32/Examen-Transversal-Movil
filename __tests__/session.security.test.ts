import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { loginUser } from '../src/services/auth';
import { connectCalendarProvider } from '../src/services/calendars';
import { registerForPushNotifications } from '../src/services/notifications';
import {
  clearSession,
  getActiveUser,
  getToken,
  saveSession,
  storageKey,
} from '../src/services/session';

describe('Seguridad de sesión y almacenamiento local', () => {
  const originalFetch = global.fetch;

  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    await clearSession();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('guarda el JWT exclusivamente en SecureStore y nunca en AsyncStorage', async () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.payload-secreto.firma-secreta';
    await saveSession(jwt, {
      id: 1,
      nombre: 'Usuario Uno',
      email: 'uno@ejemplo.cl',
      plan: 'free',
    });

    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('auth-token', jwt);

    const allKeys = await AsyncStorage.getAllKeys();
    for (const key of allKeys) {
      const value = await AsyncStorage.getItem(key);
      expect(key).not.toContain('auth-token');
      expect(value ?? '').not.toContain(jwt);
    }
  });

  it('clearSession limpia memoria y SecureStore pero conserva datos locales por usuario', async () => {
    await saveSession('jwt-usuario-1', {
      id: 1,
      nombre: 'Usuario Uno',
      email: 'uno@ejemplo.cl',
      plan: 'free',
    });

    await AsyncStorage.setItem(storageKey('events'), JSON.stringify([{ id: 'local-1' }]));
    await AsyncStorage.setItem(storageKey('queue'), JSON.stringify([{ opId: 'op-1' }]));

    await clearSession();

    expect(getToken()).toBeNull();
    expect(getActiveUser()).toBeNull();
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('auth-token');
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('auth-user');
    expect(() => storageKey('events')).toThrow();

    // Los datos del usuario 1 siguen preservados en AsyncStorage
    expect(await AsyncStorage.getItem('events:1')).toContain('local-1');
    expect(await AsyncStorage.getItem('queue:1')).toContain('op-1');
  });

  it('aísla las claves de AsyncStorage entre distintos usuarios', async () => {
    await saveSession('jwt-1', { id: 1, nombre: 'Uno', email: 'u1@ejemplo.cl', plan: 'free' });
    await AsyncStorage.setItem(storageKey('events'), JSON.stringify([{ titulo: 'Evento U1' }]));
    await AsyncStorage.setItem(storageKey('queue'), JSON.stringify([{ opId: 'op-u1' }]));

    await clearSession();
    await saveSession('jwt-2', { id: 2, nombre: 'Dos', email: 'u2@ejemplo.cl', plan: 'free' });

    expect(await AsyncStorage.getItem(storageKey('events'))).toBeNull();
    expect(await AsyncStorage.getItem(storageKey('queue'))).toBeNull();
  });

  it('no registra tokens ni contraseñas en consola durante el inicio de sesión', async () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const dbgSpy = jest.spyOn(console, 'debug').mockImplementation(() => {});

    const secretPassword = 'MiSuperPasswordSecreta99!';
    const secretJwt = 'jwt-altamente-confidencial-987654';

    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      text: async () =>
        JSON.stringify({
          token: secretJwt,
          user: { id: 5, nombre: 'Prueba', email: 'p@ejemplo.cl', plan: 'free' },
        }),
    })) as unknown as typeof fetch;

    try {
      await loginUser('p@ejemplo.cl', secretPassword);
      const secretPushToken = 'ExponentPushToken[secreto-dispositivo-999]';
      (Notifications.getExpoPushTokenAsync as jest.Mock).mockResolvedValueOnce({
        data: secretPushToken,
      });
      await registerForPushNotifications();

      const allLogs = [
        ...logSpy.mock.calls.flat(),
        ...errSpy.mock.calls.flat(),
        ...dbgSpy.mock.calls.flat(),
      ].join(' ');

      expect(allLogs).not.toContain(secretPassword);
      expect(allLogs).not.toContain(secretJwt);
      expect(allLogs).not.toContain(secretPushToken);
    } finally {
      logSpy.mockRestore();
      errSpy.mockRestore();
      dbgSpy.mockRestore();
    }
  });

  it('nunca persiste la authUrl de OAuth ni tokens de calendario en AsyncStorage o SecureStore', async () => {
    await saveSession('jwt-cal', { id: 8, nombre: 'Cal', email: 'c@ejemplo.cl', plan: 'free' });
    const oauthUrl = 'https://accounts.google.com/o/oauth2/v2/auth?state=secreto-oauth-777';

    global.fetch = jest.fn(async (url: string) => {
      if (url.includes('/connect')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () => JSON.stringify({ modo: 'real', authUrl: oauthUrl }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () => JSON.stringify({ connections: [] }),
      };
    }) as unknown as typeof fetch;

    await connectCalendarProvider('google');

    for (const key of await AsyncStorage.getAllKeys()) {
      expect((await AsyncStorage.getItem(key)) ?? '').not.toContain('secreto-oauth-777');
    }
    const store = (SecureStore as unknown as { __store: Map<string, string> }).__store;
    for (const val of store.values()) {
      expect(val).not.toContain('secreto-oauth-777');
    }
  });
});
