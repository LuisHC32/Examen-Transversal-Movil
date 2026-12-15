import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PaperProvider } from 'react-native-paper';
import { AuthProvider } from '../src/context/AuthContext';
import { EventsProvider } from '../src/context/EventsContext';
import { PreferencesProvider } from '../src/context/PreferencesContext';
import { toLocalDateKey } from '../src/components/MonthCalendar';
import { CalendarsScreen } from '../src/screens/CalendarsScreen';
import { CalendarSettingsScreen } from '../src/screens/CalendarSettingsScreen';
import { setOnline } from '../src/services/network';
import { clearSession, saveSession } from '../src/services/session';
import { saveStoredEvents } from '../src/services/storage';
import { normalTheme } from '../src/theme/theme';
import type { LocalEvent } from '../src/types/Event';

const Stack = createNativeStackNavigator();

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
            <NavigationContainer>
              <Stack.Navigator>
                <Stack.Screen name="Calendarios" component={CalendarsScreen} />
                <Stack.Screen name="CalendarSettings" component={CalendarSettingsScreen} />
              </Stack.Navigator>
            </NavigationContainer>
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );

    // Abrir la vista dedicada de sincronización desde el engranaje
    await fireEvent.press(screen.getByTestId('cal-open-settings'));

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

  it('muestra el calendario mensual con los eventos y filtra al seleccionar un día', async () => {
    await AsyncStorage.clear();
    setOnline(false);

    const now = new Date();
    const day1 = new Date(now.getFullYear(), now.getMonth(), 10, 15, 0, 0);
    const day2 = new Date(now.getFullYear(), now.getMonth(), 15, 18, 0, 0);
    const day1Key = toLocalDateKey(day1);
    const day2Key = toLocalDateKey(day2);

    const sampleEvents: LocalEvent[] = [
      {
        id: 'cal-ev-1',
        remoteId: 101,
        ownerId: 1,
        titulo: 'Taller de diseño',
        descripcion: 'Sesión práctica',
        categoria: 'cultura',
        etiquetas: [],
        startsAt: day1.toISOString(),
        endsAt: new Date(day1.getTime() + 3600000).toISOString(),
        zonaHoraria: 'America/Santiago',
        lugar: 'Centro Cultural',
        latitude: null,
        longitude: null,
        estado: 'publicado',
        visibilidad: 'publico',
        cupo: 20,
        provider: null,
        externalId: null,
        version: 1,
        createdAt: day1.toISOString(),
        updatedAt: day1.toISOString(),
        miAsistencia: 'asistire',
        asistentesConfirmados: 2,
        pendingSync: false,
      },
      {
        id: 'cal-ev-2',
        remoteId: 102,
        ownerId: 1,
        titulo: 'Concierto acústico',
        descripcion: 'Música al aire libre',
        categoria: 'musica',
        etiquetas: [],
        startsAt: day2.toISOString(),
        endsAt: new Date(day2.getTime() + 3600000).toISOString(),
        zonaHoraria: 'America/Santiago',
        lugar: 'Parque Central',
        latitude: null,
        longitude: null,
        estado: 'publicado',
        visibilidad: 'publico',
        cupo: 50,
        provider: null,
        externalId: null,
        version: 1,
        createdAt: day2.toISOString(),
        updatedAt: day2.toISOString(),
        miAsistencia: null,
        asistentesConfirmados: 5,
        pendingSync: false,
      },
    ];

    await saveStoredEvents(sampleEvents);

    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <EventsProvider>
              <CalendarsScreen />
            </EventsProvider>
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Taller de diseño')).toBeTruthy();
      expect(screen.getByText('Concierto acústico')).toBeTruthy();
    });

    // Seleccionar día 15 filtra solo al evento de ese día
    await fireEvent.press(screen.getByTestId(`cal-day-${day2Key}`));
    await waitFor(() => {
      expect(screen.queryByText('Taller de diseño')).toBeNull();
      expect(screen.getByText('Concierto acústico')).toBeTruthy();
    });

    // Seleccionar día 10 muestra el evento del día 10
    await fireEvent.press(screen.getByTestId(`cal-day-${day1Key}`));
    await waitFor(() => {
      expect(screen.getByText('Taller de diseño')).toBeTruthy();
      expect(screen.queryByText('Concierto acústico')).toBeNull();
    });

    // Volver a ver todo el mes restaura ambos eventos
    await fireEvent.press(screen.getByTestId('cal-show-month'));
    await waitFor(() => {
      expect(screen.getByText('Taller de diseño')).toBeTruthy();
      expect(screen.getByText('Concierto acústico')).toBeTruthy();
    });

    setOnline(true);
  });
});
