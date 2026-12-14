import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import {
  connectCalendarProvider,
  exportSingleEventIcs,
  importFromCalendarProvider,
  pickAndImportIcsFile,
  syncCalendarProvider,
} from '../src/services/calendars';
import { clearSession, saveSession } from '../src/services/session';

describe('Servicio de calendarios externos e .ics (calendars.ts)', () => {
  const originalFetch = global.fetch;

  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    await clearSession();
    await saveSession('jwt-1', { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'premium' });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('abre WebBrowser con authUrl en modo real sin persistir la authUrl y luego consulta connections', async () => {
    const authUrl = 'https://accounts.google.com/o/oauth2/v2/auth?state=signed-state-123';
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/calendars/google/connect') && init?.method === 'POST') {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () => JSON.stringify({ modo: 'real', authUrl }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () =>
          JSON.stringify({
            connections: [
              {
                provider: 'google',
                modo: 'real',
                conectado: true,
                cuenta: 'luis@gmail.com',
                autoSync: false,
                ultimaSync: null,
              },
            ],
          }),
      };
    }) as unknown as typeof fetch;

    const res = await connectCalendarProvider('google');
    expect(res.modo).toBe('real');
    expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledWith(authUrl, 'eventos://calendars');
    expect(res.connections[0].conectado).toBe(true);

    // La authUrl nunca se guarda en AsyncStorage ni SecureStore
    const keys = await AsyncStorage.getAllKeys();
    for (const k of keys) {
      expect((await AsyncStorage.getItem(k)) ?? '').not.toContain(authUrl);
    }
    const secureStore = (SecureStore as unknown as { __store: Map<string, string> }).__store;
    for (const val of secureStore.values()) {
      expect(val).not.toContain(authUrl);
    }
  });

  it('conecta en modo sandbox directamente, sincroniza, importa, lee .ics con DocumentPicker y exporta con Sharing', async () => {
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/calendars/outlook/connect')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () => JSON.stringify({ modo: 'sandbox', conectado: true }),
        };
      }
      if (url.endsWith('/calendars/connections')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              connections: [
                {
                  provider: 'outlook',
                  modo: 'sandbox',
                  conectado: true,
                  cuenta: 'Modo demostración',
                  autoSync: false,
                  ultimaSync: null,
                },
              ],
            }),
        };
      }
      if (url.endsWith('/calendars/outlook/sync')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () => JSON.stringify({ sincronizados: 2, errores: 0 }),
        };
      }
      if (url.endsWith('/calendars/outlook/import')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({ creados: 3, actualizados: 1, omitidos: 2, errores: 0 }),
        };
      }
      if (url.endsWith('/calendars/import/ics') && init?.method === 'POST') {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({ creados: 1, actualizados: 0, omitidos: 0, errores: 0 }),
        };
      }
      if (url.endsWith('/events/5/export.ics')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'text/calendar; charset=utf-8' },
          text: async () => 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n',
        };
      }
      // Lectura de archivo seleccionado por DocumentPicker
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'text/calendar' },
        text: async () => 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n',
      };
    }) as unknown as typeof fetch;

    const sb = await connectCalendarProvider('outlook');
    expect(sb.modo).toBe('sandbox');
    expect(WebBrowser.openAuthSessionAsync).not.toHaveBeenCalled();

    const syncRes = await syncCalendarProvider('outlook');
    expect(syncRes).toEqual({ sincronizados: 2, errores: 0 });

    const impRes = await importFromCalendarProvider(
      'outlook',
      '2026-12-01T00:00:00.000Z',
      '2026-12-31T00:00:00.000Z'
    );
    expect(impRes.creados).toBe(3);

    (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///cache/prueba.ics', name: 'prueba.ics' }],
    });
    const icsImp = await pickAndImportIcsFile();
    expect(icsImp?.creados).toBe(1);

    await exportSingleEventIcs(5);
    expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
  });
});
