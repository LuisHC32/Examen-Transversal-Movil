import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PaperProvider } from 'react-native-paper';
import { AuthProvider } from '../src/context/AuthContext';
import { EventsProvider } from '../src/context/EventsContext';
import { PreferencesProvider } from '../src/context/PreferencesContext';
import { EventFormScreen } from '../src/screens/EventFormScreen';
import { EventListScreen } from '../src/screens/EventListScreen';
import { setOnline } from '../src/services/network';
import { loadQueue } from '../src/services/queue';
import { clearSession, saveSession } from '../src/services/session';
import { normalTheme } from '../src/theme/theme';

const Stack = createNativeStackNavigator();

describe('Flujo sin conexión y resincronización (offline.test.tsx)', () => {
  const originalFetch = global.fetch;

  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    await clearSession();
    setOnline(false);
    await saveSession('jwt-1', { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'free' });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    setOnline(true);
  });

  it('permite crear un evento sin red, muestra el aviso offline y sincroniza al reconectar', async () => {
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/events') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              event: {
                id: 501,
                ownerId: 1,
                ...body,
                estado: 'borrador',
                provider: null,
                externalId: null,
                version: 1,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                miAsistencia: null,
                asistentesConfirmados: 0,
              },
            }),
        };
      }
      if (url.includes('/events/changes')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              eventos: [],
              eliminados: [],
              asistencias: [],
              ahora: new Date().toISOString(),
            }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () =>
          JSON.stringify({
            items: [],
            total: 0,
            page: 1,
            limit: 50,
            user: { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'free' },
            preferencias: {},
          }),
      };
    }) as unknown as typeof fetch;

    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <EventsProvider>
              <NavigationContainer>
                <Stack.Navigator>
                  <Stack.Screen name="MisEventos" component={EventListScreen} />
                  <Stack.Screen name="EventForm" component={EventFormScreen} />
                </Stack.Navigator>
              </NavigationContainer>
            </EventsProvider>
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByText('Sin conexión. Tus cambios se enviarán al reconectar.')
      ).toBeTruthy();
    });

    // Crear un evento estando sin conexión
    await fireEvent.press(screen.getByTestId('fab-new-event'));
    await waitFor(() => expect(screen.getByTestId('event-title-input')).toBeTruthy());

    await fireEvent.changeText(screen.getByTestId('event-title-input'), 'Evento en modo avión');
    await fireEvent.changeText(screen.getByTestId('event-start-input'), '2026-12-28 15:00');
    await fireEvent.changeText(screen.getByTestId('event-end-input'), '2026-12-28 17:00');
    await fireEvent.press(screen.getByTestId('event-form-submit'));

    await waitFor(() => {
      expect(screen.getByText('Evento en modo avión')).toBeTruthy();
    });

    const pendingQueue = await loadQueue();
    expect(pendingQueue).toHaveLength(1);
    expect(pendingQueue[0].type).toBe('create');

    // Al volver la red se sincroniza la cola y el banner informa los cambios sincronizados
    await act(async () => {
      setOnline(true);
    });

    await waitFor(() => {
      expect(screen.getByText('1 cambio sincronizado')).toBeTruthy();
    });

    expect(await loadQueue()).toHaveLength(0);
  });
});
