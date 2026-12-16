import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PaperProvider } from 'react-native-paper';
import { AuthProvider } from '../src/context/AuthContext';
import { PreferencesProvider, usePreferences } from '../src/context/PreferencesContext';
import { ProfileScreen } from '../src/screens/ProfileScreen';
import { setOnline } from '../src/services/network';
import { clearSession, saveSession } from '../src/services/session';

const Tab = createBottomTabNavigator();

function DummyEventsScreen() {
  return null;
}

function Wrapper() {
  const { theme } = usePreferences();
  return (
    <PaperProvider theme={theme}>
      <AuthProvider>
        <NavigationContainer>
          <Tab.Navigator>
            <Tab.Screen name="Perfil" component={ProfileScreen} />
            <Tab.Screen name="MisEventos" component={DummyEventsScreen} />
          </Tab.Navigator>
        </NavigationContainer>
      </AuthProvider>
    </PaperProvider>
  );
}

describe('ProfileScreen', () => {
  const originalFetch = global.fetch;

  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    await clearSession();
    setOnline(true);
    await saveSession('jwt-1', { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'free' });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('muestra contadores, plan actual, interruptor demo y actualiza preferencias de accesibilidad', async () => {
    let currentPlan: 'free' | 'premium' = 'free';
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/users/me/profile')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              user: { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: currentPlan },
              plan: currentPlan,
              capacidades: {
                cambioPlanDemo: true,
                maxRecordatoriosPorEvento: currentPlan === 'premium' ? null : 1,
                maxCalendarios: currentPlan === 'premium' ? 2 : 1,
                autoSyncCalendario: currentPlan === 'premium',
                exportacionMasivaIcs: currentPlan === 'premium',
                maxRecomendaciones: currentPlan === 'premium' ? 10 : 3,
              },
              preferencias: {
                pushActivado: true,
                canalRecordatorios: true,
                canalCambiosEstado: true,
                recordatoriosMin: [60],
                silencioDesde: null,
                silencioHasta: null,
                zonaHoraria: 'America/Santiago',
                altoContraste: false,
                escalaTexto: 'normal',
                reducirMovimiento: false,
                atajosTeclado: true,
              },
              resumen: { eventosCreados: 4, eventosAsistidos: 2 },
            }),
        };
      }
      if (url.includes('/users/me/plan') && init?.method === 'PUT') {
        currentPlan = 'premium';
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              user: { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'premium' },
              plan: 'premium',
            }),
        };
      }
      if (url.includes('/users/me/preferences') && init?.method === 'PATCH') {
        const patch = JSON.parse(String(init.body));
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              preferencias: {
                pushActivado: true,
                canalRecordatorios: true,
                canalCambiosEstado: true,
                recordatoriosMin: [60],
                silencioDesde: null,
                silencioHasta: null,
                zonaHoraria: 'America/Santiago',
                altoContraste: false,
                escalaTexto: 'normal',
                reducirMovimiento: false,
                atajosTeclado: true,
                ...patch,
              },
            }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () =>
          JSON.stringify({
            user: { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: currentPlan },
            preferencias: {},
          }),
      };
    }) as unknown as typeof fetch;

    const screen = await render(
      <PreferencesProvider>
        <Wrapper />
      </PreferencesProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Plan Gratuito')).toBeTruthy();
      expect(screen.getByText('4')).toBeTruthy();
      expect(screen.getByText('2')).toBeTruthy();
      expect(screen.getByTestId('profile-demo-plan-switch')).toBeTruthy();
    });

    await fireEvent(screen.getByTestId('profile-demo-plan-switch'), 'valueChange', true);
    await waitFor(() => {
      expect(screen.getByText('Plan Premium')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('pref-scale-grande'));
    await waitFor(() => {
      expect(screen.getByTestId('pref-scale-grande').props.accessibilityState.selected).toBe(true);
    });
  });

  it('en plan free las antelaciones de recordatorio funcionan como selección única', async () => {
    const patchPayloads: Array<Record<string, unknown>> = [];
    let storedLeadTimes = [60];
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/users/me/profile')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              user: { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'free' },
              plan: 'free',
              capacidades: {
                cambioPlanDemo: true,
                maxRecordatoriosPorEvento: 1,
                maxCalendarios: 1,
                autoSyncCalendario: false,
                exportacionMasivaIcs: false,
                maxRecomendaciones: 3,
              },
              preferencias: {
                pushActivado: true,
                canalRecordatorios: true,
                canalCambiosEstado: true,
                recordatoriosMin: storedLeadTimes,
                silencioDesde: null,
                silencioHasta: null,
                zonaHoraria: 'America/Santiago',
                altoContraste: false,
                escalaTexto: 'normal',
                reducirMovimiento: false,
                atajosTeclado: true,
              },
              resumen: { eventosCreados: 1, eventosAsistidos: 0 },
            }),
        };
      }
      if (url.includes('/users/me/preferences') && init?.method === 'PATCH') {
        const patch = JSON.parse(String(init.body)) as Record<string, unknown>;
        patchPayloads.push(patch);
        if (Array.isArray(patch.recordatoriosMin)) {
          storedLeadTimes = patch.recordatoriosMin as number[];
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              preferencias: {
                pushActivado: true,
                canalRecordatorios: true,
                canalCambiosEstado: true,
                recordatoriosMin: storedLeadTimes,
                silencioDesde: null,
                silencioHasta: null,
                zonaHoraria: 'America/Santiago',
                altoContraste: false,
                escalaTexto: 'normal',
                reducirMovimiento: false,
                atajosTeclado: true,
                ...patch,
              },
            }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () =>
          JSON.stringify({
            user: { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'free' },
            preferencias: { recordatoriosMin: storedLeadTimes },
          }),
      };
    }) as unknown as typeof fetch;

    const screen = await render(
      <PreferencesProvider>
        <Wrapper />
      </PreferencesProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('pref-lead-60').props.accessibilityState.selected).toBe(true);
      expect(screen.getByTestId('pref-lead-15').props.accessibilityState.selected).toBe(false);
    });

    await fireEvent.press(screen.getByTestId('pref-lead-15'));

    await waitFor(() => {
      expect(screen.getByTestId('pref-lead-15').props.accessibilityState.selected).toBe(true);
      expect(screen.getByTestId('pref-lead-60').props.accessibilityState.selected).toBe(false);
    });
    expect(patchPayloads).toContainEqual({ recordatoriosMin: [15] });
  });
});
