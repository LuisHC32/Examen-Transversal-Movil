import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { PaperProvider } from 'react-native-paper';
import { PreferencesProvider } from '../src/context/PreferencesContext';
import { NotificationsScreen } from '../src/screens/NotificationsScreen';
import { setOnline } from '../src/services/network';
import { clearSession, saveSession } from '../src/services/session';
import { normalTheme } from '../src/theme/theme';

const Stack = createNativeStackNavigator();

describe('NotificationsScreen', () => {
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

  it('muestra aviso cuando falta permiso, lista notificaciones y permite enviar prueba y marcar todas leídas', async () => {
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      status: 'denied',
      granted: false,
    });

    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/notifications/test') && init?.method === 'POST') {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              enviada: true,
              notification: {
                id: 2,
                userId: 1,
                eventId: null,
                tipo: 'prueba',
                titulo: 'Notificación de prueba',
                cuerpo: 'Tus notificaciones están configuradas correctamente.',
                dedupeKey: 'prueba:1:1',
                leida: false,
                pushEstado: 'enviada',
                pushIntentos: 1,
                createdAt: new Date().toISOString(),
              },
            }),
        };
      }
      if (url.includes('/notifications/read-all') && init?.method === 'POST') {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () => JSON.stringify({ marcadas: 2 }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () =>
          JSON.stringify({
            items: [
              {
                id: 1,
                userId: 1,
                eventId: 10,
                tipo: 'recordatorio',
                titulo: 'Recordatorio: Concierto',
                cuerpo: 'Tu evento comienza en 1 hora.',
                dedupeKey: 'recordatorio:10:60:1',
                leida: false,
                pushEstado: 'enviada',
                pushIntentos: 1,
                createdAt: new Date().toISOString(),
              },
            ],
            total: 1,
            unreadCount: 1,
            page: 1,
            limit: 50,
          }),
      };
    }) as unknown as typeof fetch;

    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <NavigationContainer>
            <Stack.Navigator>
              <Stack.Screen name="Notificaciones" component={NotificationsScreen} />
            </Stack.Navigator>
          </NavigationContainer>
        </PaperProvider>
      </PreferencesProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('notif-permission-banner')).toBeTruthy();
      expect(screen.getByText('Recordatorio: Concierto')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('notif-send-test'));
    await waitFor(() => {
      expect(screen.getByText('Notificación de prueba')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('notif-mark-all-read'));
    await waitFor(() => {
      expect(
        screen.getByText('Todas las notificaciones fueron marcadas como leídas.')
      ).toBeTruthy();
    });
  });
});
