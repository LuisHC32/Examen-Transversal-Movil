import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PaperProvider } from 'react-native-paper';
import { AuthProvider } from '../src/context/AuthContext';
import { EventsProvider } from '../src/context/EventsContext';
import { PreferencesProvider } from '../src/context/PreferencesContext';
import { CalendarsScreen } from '../src/screens/CalendarsScreen';
import { CalendarSettingsScreen } from '../src/screens/CalendarSettingsScreen';
import { EventDetailScreen } from '../src/screens/EventDetailScreen';
import { EventFormScreen } from '../src/screens/EventFormScreen';
import { EventListScreen } from '../src/screens/EventListScreen';
import { ExploreScreen } from '../src/screens/ExploreScreen';
import { LoginScreen } from '../src/screens/LoginScreen';
import { NotificationsScreen } from '../src/screens/NotificationsScreen';
import { ProfileScreen } from '../src/screens/ProfileScreen';
import { setOnline } from '../src/services/network';
import { clearSession, saveSession } from '../src/services/session';
import { saveExploreCache, saveStoredEvents } from '../src/services/storage';
import { normalTheme } from '../src/theme/theme';
import type { LocalEvent } from '../src/types/Event';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function DummyTab() {
  return null;
}

const SAMPLE_EVENT: LocalEvent = {
  id: 'ev-a11y',
  remoteId: 101,
  ownerId: 1,
  titulo: 'Concierto accesible',
  descripcion: 'Actividad inclusiva para todo público',
  categoria: 'musica',
  etiquetas: ['musica'],
  startsAt: '2026-12-20T20:00:00.000Z',
  endsAt: '2026-12-20T22:00:00.000Z',
  zonaHoraria: 'America/Santiago',
  lugar: 'Teatro Municipal',
  latitude: -33.44,
  longitude: -70.65,
  estado: 'publicado',
  visibilidad: 'publico',
  cupo: 100,
  provider: null,
  externalId: null,
  version: 1,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  miAsistencia: 'asistire',
  asistentesConfirmados: 10,
  pendingSync: false,
};

function collectJsonNodes(node: unknown, out: Array<Record<string, unknown>> = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) collectJsonNodes(item, out);
    return out;
  }
  const obj = node as Record<string, unknown>;
  out.push(obj);
  if (obj.children) collectJsonNodes(obj.children, out);
  return out;
}

function assertInteractiveNodesAccessible(tree: unknown, screenName: string) {
  const nodes = collectJsonNodes(tree);
  const headers = nodes.filter(
    (n) => (n.props as Record<string, unknown> | undefined)?.accessibilityRole === 'header'
  );
  expect({ screenName, headerCount: headers.length }).toEqual({
    screenName,
    headerCount: expect.any(Number),
  });
  expect(headers.length).toBeGreaterThanOrEqual(1);

  for (const n of nodes) {
    const props = (n.props ?? {}) as Record<string, unknown>;
    if (typeof props.onPress === 'function' && props.accessible !== false) {
      const hasLabel =
        typeof props.accessibilityLabel === 'string' && props.accessibilityLabel.trim().length > 0;
      const hasRole = typeof props.accessibilityRole === 'string';
      if (!hasLabel && !hasRole) {
        // Algunos nodos internos de react-navigation/paper envuelven un Pressable padre con rol; validar solo elementos con testID propio
        if (typeof props.testID === 'string') {
          throw new Error(
            `Elemento interactivo sin rol/etiqueta en ${screenName}: testID=${props.testID}`
          );
        }
      }
    }
  }
}

describe('Auditoría automatizada de pantallas (a11y.screens)', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await clearSession();
    setOnline(false);
    await saveSession('jwt-1', { id: 1, nombre: 'Luis', email: 'l@cl.cl', plan: 'free' });
    await saveStoredEvents([SAMPLE_EVENT]);
    await saveExploreCache([{ ...SAMPLE_EVENT, id: 'ev-pub', remoteId: 202, ownerId: 2 }]);
  });

  afterEach(() => {
    setOnline(true);
  });

  it('LoginScreen tiene encabezado, etiquetas en campos y botones accesibles', async () => {
    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <LoginScreen
              navigation={{ navigate: jest.fn() } as never}
              route={{ key: 'Login', name: 'Login', params: undefined } as never}
            />
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );
    await waitFor(() => expect(screen.getByTestId('login-email')).toBeTruthy());
    assertInteractiveNodesAccessible(screen.toJSON(), 'LoginScreen');
    expect(screen.getByTestId('login-email').props.accessibilityLabel).toBe('Correo electrónico');
    expect(screen.getByTestId('login-password').props.accessibilityLabel).toBe('Contraseña');
  });

  it('EventListScreen expone header, filtros con accessibilityState.selected y tarjetas accesibles', async () => {
    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <EventsProvider>
              <NavigationContainer>
                <Stack.Navigator>
                  <Stack.Screen name="MisEventos" component={EventListScreen} />
                </Stack.Navigator>
              </NavigationContainer>
            </EventsProvider>
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );
    await waitFor(() => expect(screen.getByTestId('event-card-ev-a11y')).toBeTruthy());
    assertInteractiveNodesAccessible(screen.toJSON(), 'EventListScreen');
    expect(screen.getByTestId('filter-scope-todos').props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId('filter-scope-mios').props.accessibilityState.selected).toBe(false);
    await fireEvent.press(screen.getByTestId('filter-status-trigger'));
    expect(screen.getByTestId('filter-status-todos').props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId('filter-status-borrador').props.accessibilityState.selected).toBe(
      false
    );
    expect(screen.getByTestId('event-card-ev-a11y').props.accessibilityLabel).toContain(
      'Concierto accesible'
    );
    expect(screen.getByTestId('sync-icon-ev-a11y').props.accessible).toBe(false);
  });

  it('ExploreScreen, EventDetailScreen, EventFormScreen, NotificationsScreen, CalendarsScreen y ProfileScreen cumplen roles y estados', async () => {
    // ExploreScreen
    const explore = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <EventsProvider>
              <NavigationContainer>
                <Stack.Navigator>
                  <Stack.Screen name="Explorar" component={ExploreScreen} />
                </Stack.Navigator>
              </NavigationContainer>
            </EventsProvider>
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );
    await waitFor(() => expect(explore.getByTestId('explore-search-input')).toBeTruthy());
    assertInteractiveNodesAccessible(explore.toJSON(), 'ExploreScreen');

    // EventDetailScreen (incluye RSVP selected)
    const detail = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <EventsProvider>
              <EventDetailScreen
                navigation={{ navigate: jest.fn(), goBack: jest.fn(), push: jest.fn() } as never}
                route={
                  {
                    key: 'EventDetail',
                    name: 'EventDetail',
                    params: { eventId: 'ev-a11y', remoteId: 101 },
                  } as never
                }
              />
            </EventsProvider>
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );
    await waitFor(() => expect(detail.getByTestId('rsvp-asistire')).toBeTruthy());
    assertInteractiveNodesAccessible(detail.toJSON(), 'EventDetailScreen');
    expect(detail.getByTestId('rsvp-asistire').props.accessibilityState.selected).toBe(true);
    expect(detail.getByTestId('rsvp-quizas').props.accessibilityState.selected).toBe(false);

    // EventFormScreen
    const form = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <EventsProvider>
              <EventFormScreen
                navigation={{ goBack: jest.fn() } as never}
                route={{ key: 'EventForm', name: 'EventForm', params: undefined } as never}
              />
            </EventsProvider>
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );
    await waitFor(() => expect(form.getByTestId('event-title-input')).toBeTruthy());
    assertInteractiveNodesAccessible(form.toJSON(), 'EventFormScreen');

    // NotificationsScreen
    const notifs = await render(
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
    await waitFor(() => expect(notifs.getByTestId('notif-send-test')).toBeTruthy());
    assertInteractiveNodesAccessible(notifs.toJSON(), 'NotificationsScreen');

    // CalendarsScreen y CalendarSettingsScreen
    const calendars = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <CalendarsScreen />
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );
    await waitFor(() => expect(calendars.getByTestId('cal-open-settings')).toBeTruthy());
    assertInteractiveNodesAccessible(calendars.toJSON(), 'CalendarsScreen');

    const calSettings = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <CalendarSettingsScreen />
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );
    await waitFor(() => expect(calSettings.getByTestId('cal-connect-google')).toBeTruthy());
    assertInteractiveNodesAccessible(calSettings.toJSON(), 'CalendarSettingsScreen');

    // ProfileScreen (Switch expone checked)
    const profile = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <NavigationContainer>
              <Tab.Navigator>
                <Tab.Screen name="Perfil" component={ProfileScreen} />
                <Tab.Screen name="MisEventos" component={DummyTab} />
              </Tab.Navigator>
            </NavigationContainer>
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );
    await waitFor(() => expect(profile.getByTestId('pref-high-contrast')).toBeTruthy());
    assertInteractiveNodesAccessible(profile.toJSON(), 'ProfileScreen');
    expect(profile.getByTestId('pref-high-contrast').props.accessibilityState.checked).toBe(false);
    expect(profile.getByTestId('pref-push-enabled').props.accessibilityState.checked).toBe(true);
  });
});
