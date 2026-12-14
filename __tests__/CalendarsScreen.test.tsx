import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { PaperProvider } from 'react-native-paper';
import { AuthProvider } from '../src/context/AuthContext';
import { PreferencesProvider } from '../src/context/PreferencesContext';
import { CalendarsScreen } from '../src/screens/CalendarsScreen';
import { setOnline } from '../src/services/network';
import { clearSession, saveSession } from '../src/services/session';
import { normalTheme } from '../src/theme/theme';

describe('CalendarsScreen', () => {
  const originalFetch = global.fetch;

  beforeEach(async () => {
    jest.clearAllMocks();
    await clearSession();
    setOnline(true);
    await saveSession('jwt-1', { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'free' });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('muestra bloqueo premium en free, conecta en sandbox, muestra resumen de importación y maneja 502 con reintento', async () => {
    let googleConnected = false;
    let failSyncOnce = true;

    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/calendars/google/connect') && init?.method === 'POST') {
        googleConnected = true;
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () => JSON.stringify({ modo: 'sandbox', conectado: true }),
        };
      }
      if (url.includes('/calendars/connections')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              connections: [
                {
                  provider: 'google',
                  modo: 'sandbox',
                  conectado: googleConnected,
                  cuenta: googleConnected ? 'Modo demostración' : null,
                  autoSync: false,
                  ultimaSync: null,
                },
                {
                  provider: 'outlook',
                  modo: 'sandbox',
                  conectado: false,
                  cuenta: null,
                  autoSync: false,
                  ultimaSync: null,
                },
              ],
            }),
        };
      }
      if (url.includes('/calendars/google/import') && init?.method === 'POST') {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({ creados: 3, actualizados: 1, omitidos: 2, errores: 0 }),
        };
      }
      if (url.includes('/calendars/google/sync') && init?.method === 'POST') {
        if (failSyncOnce) {
          failSyncOnce = false;
          return {
            ok: false,
            status: 502,
            headers: { get: () => 'application/json' },
            text: async () =>
              JSON.stringify({
                error: 'No se pudo sincronizar con Google Calendar. Inténtalo más tarde.',
                codigo: 'PROVEEDOR_NO_DISPONIBLE',
              }),
          };
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () => JSON.stringify({ sincronizados: 2, errores: 0 }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () =>
          JSON.stringify({
            user: { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'free' },
            preferencias: {},
          }),
      };
    }) as unknown as typeof fetch;

    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <CalendarsScreen />
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('cal-connect-google')).toBeTruthy();
      expect(screen.getByTestId('cal-export-all-ics').props.accessibilityState.disabled).toBe(true);
    });

    // Conectar en sandbox
    await fireEvent.press(screen.getByTestId('cal-connect-google'));
    await waitFor(() => {
      expect(screen.getByTestId('cal-sync-google')).toBeTruthy();
      expect(screen.getByTestId('cal-autosync-google').props.accessibilityState.disabled).toBe(
        true
      );
    });

    // Importar y ver resumen exacto
    await fireEvent.press(screen.getByTestId('cal-import-google'));
    await waitFor(() => {
      expect(screen.getByText('3 creados, 1 actualizados, 2 omitidos')).toBeTruthy();
    });

    // Sincronización con 502 muestra aviso y botón Reintentar
    await fireEvent.press(screen.getByTestId('cal-sync-google'));
    await waitFor(() => {
      expect(
        screen.getByText('No se pudo sincronizar con Google Calendar. Lo intentaremos de nuevo.')
      ).toBeTruthy();
      expect(screen.getByTestId('calendars-retry-btn')).toBeTruthy();
    });

    // Reintentar tiene éxito
    await fireEvent.press(screen.getByTestId('calendars-retry-btn'));
    await waitFor(() => {
      expect(screen.getByText('2 eventos sincronizados')).toBeTruthy();
    });
  });
});
