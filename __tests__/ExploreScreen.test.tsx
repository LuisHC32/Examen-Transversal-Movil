import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PaperProvider } from 'react-native-paper';
import { AuthProvider } from '../src/context/AuthContext';
import { EventsProvider } from '../src/context/EventsContext';
import { PreferencesProvider } from '../src/context/PreferencesContext';
import { ExploreScreen } from '../src/screens/ExploreScreen';
import { setOnline } from '../src/services/network';
import { clearSession, saveSession } from '../src/services/session';
import { saveExploreCache, saveStoredEvents } from '../src/services/storage';
import { normalTheme } from '../src/theme/theme';
import type { LocalEvent } from '../src/types/Event';

const Stack = createNativeStackNavigator();

const PUBLIC_EVENTS: LocalEvent[] = [
  {
    id: 'pub-1',
    remoteId: 10,
    ownerId: 2,
    titulo: 'Taller de fotografía urbana',
    descripcion: 'Recorrido fotográfico',
    categoria: 'cultura',
    etiquetas: ['foto'],
    startsAt: '2026-12-15T22:43:00.000Z',
    endsAt: '2026-12-16T00:43:00.000Z',
    zonaHoraria: 'America/Santiago',
    lugar: 'Plaza de Armas, Santiago',
    latitude: null,
    longitude: null,
    estado: 'publicado',
    visibilidad: 'publico',
    cupo: 30,
    provider: null,
    externalId: null,
    version: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    miAsistencia: null,
    asistentesConfirmados: 4,
    pendingSync: false,
  },
  {
    id: 'pub-2',
    remoteId: 11,
    ownerId: 2,
    titulo: 'Concierto acústico al atardecer',
    descripcion: 'Música en vivo al aire libre',
    categoria: 'musica',
    etiquetas: ['musica'],
    startsAt: '2026-12-16T22:43:00.000Z',
    endsAt: '2026-12-17T00:43:00.000Z',
    zonaHoraria: 'America/Santiago',
    lugar: 'Parque Bustamante, Providencia',
    latitude: null,
    longitude: null,
    estado: 'publicado',
    visibilidad: 'publico',
    cupo: 100,
    provider: null,
    externalId: null,
    version: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    miAsistencia: null,
    asistentesConfirmados: 12,
    pendingSync: false,
  },
];

describe('ExploreScreen', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await clearSession();
    setOnline(false);
    await saveSession('jwt-1', { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'free' });
    await saveExploreCache(PUBLIC_EVENTS);
  });

  afterEach(() => {
    setOnline(true);
  });

  it('filtra eventos públicos por categoría y búsqueda, y permite actualizar RSVP con aviso cerrable', async () => {
    const screen = await render(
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

    await waitFor(() => {
      expect(screen.getByText('Taller de fotografía urbana')).toBeTruthy();
      expect(screen.getByText('Concierto acústico al atardecer')).toBeTruthy();
    });

    // Filtrar por categoría Música
    await fireEvent.press(screen.getByTestId('explore-cat-musica'));
    await waitFor(() => {
      expect(screen.queryByText('Taller de fotografía urbana')).toBeNull();
      expect(screen.getByText('Concierto acústico al atardecer')).toBeTruthy();
    });

    // Volver a Todas y buscar texto sin resultados -> muestra estado vacío de búsqueda
    await fireEvent.press(screen.getByTestId('explore-cat-todas'));
    await fireEvent.changeText(screen.getByTestId('explore-search-input'), 'inexistente');
    await waitFor(() => {
      expect(
        screen.getByText('No encontramos eventos públicos con esa búsqueda.')
      ).toBeTruthy();
    });

    // Limpiar búsqueda y seleccionar RSVP "No asistiré"
    await fireEvent.press(screen.getByTestId('explore-search-clear'));
    await waitFor(() => {
      expect(screen.getByTestId('explore-rsvp-pub-1-no_asistire')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('explore-rsvp-pub-1-no_asistire'));
    await waitFor(() => {
      expect(screen.getByTestId('explore-attendance-banner')).toBeTruthy();
      expect(screen.getAllByText('Indicaste que no asistirás').length).toBeGreaterThanOrEqual(1);
    });

    // Cerrar aviso de asistencia
    await fireEvent.press(screen.getByTestId('explore-banner-close'));
    await waitFor(() => {
      expect(screen.queryByTestId('explore-attendance-banner')).toBeNull();
    });
  });

  it('oculta automáticamente el aviso de asistencia después de 5 segundos', async () => {
    jest.useFakeTimers();
    try {
      const screen = await render(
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

      await waitFor(() => {
        expect(screen.getByTestId('explore-rsvp-pub-1-no_asistire')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('explore-rsvp-pub-1-no_asistire'));
      await waitFor(() => {
        expect(screen.getByTestId('explore-attendance-banner')).toBeTruthy();
      });

      await act(async () => {
        jest.advanceTimersByTime(4999);
      });
      expect(screen.getByTestId('explore-attendance-banner')).toBeTruthy();

      await act(async () => {
        jest.advanceTimersByTime(1);
      });
      expect(screen.queryByTestId('explore-attendance-banner')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('muestra también los eventos públicos publicados propios y excluye borradores o privados', async () => {
    await saveExploreCache([]);
    await saveStoredEvents([
      {
        ...PUBLIC_EVENTS[0],
        id: 'own-pub',
        remoteId: 30,
        ownerId: 1,
        titulo: 'Evento público propio',
        estado: 'publicado',
        visibilidad: 'publico',
      },
      {
        ...PUBLIC_EVENTS[0],
        id: 'own-draft',
        remoteId: 31,
        ownerId: 1,
        titulo: 'Evento borrador propio',
        estado: 'borrador',
        visibilidad: 'publico',
      },
      {
        ...PUBLIC_EVENTS[0],
        id: 'own-private',
        remoteId: 32,
        ownerId: 1,
        titulo: 'Evento privado propio',
        estado: 'publicado',
        visibilidad: 'privado',
      },
    ]);

    const screen = await render(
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

    await waitFor(() => {
      expect(screen.getByText('Evento público propio')).toBeTruthy();
    });
    expect(screen.queryByText('Evento borrador propio')).toBeNull();
    expect(screen.queryByText('Evento privado propio')).toBeNull();
  });

  it('muestra eventos públicos suspendidos con insignia Suspendido y RSVP deshabilitado', async () => {
    await saveExploreCache([
      {
        ...PUBLIC_EVENTS[0],
        id: 'pub-susp',
        remoteId: 40,
        ownerId: 2,
        titulo: 'Feria temporalmente pausada',
        estado: 'suspendido',
        visibilidad: 'publico',
      },
    ]);

    const screen = await render(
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

    await waitFor(() => {
      expect(screen.getByText('Feria temporalmente pausada')).toBeTruthy();
      expect(screen.getByText('Suspendido')).toBeTruthy();
    });
    expect(
      screen.getByText('Este evento está suspendido y no acepta confirmaciones de asistencia.')
    ).toBeTruthy();
    expect(
      screen.getByTestId('explore-rsvp-pub-susp-asistire').props.accessibilityState?.disabled
    ).toBe(true);
  });
});
