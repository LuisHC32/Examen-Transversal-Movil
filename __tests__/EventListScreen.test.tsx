import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PaperProvider } from 'react-native-paper';
import { AuthProvider } from '../src/context/AuthContext';
import { EventsProvider } from '../src/context/EventsContext';
import { PreferencesProvider } from '../src/context/PreferencesContext';
import { EventListScreen } from '../src/screens/EventListScreen';
import { setOnline } from '../src/services/network';
import { clearSession, saveSession } from '../src/services/session';
import { saveStoredEvents } from '../src/services/storage';
import { normalTheme } from '../src/theme/theme';
import type { LocalEvent } from '../src/types/Event';

const Stack = createNativeStackNavigator();

const SAMPLE_EVENTS: LocalEvent[] = [
  {
    id: 'ev-1',
    remoteId: 1,
    ownerId: 1,
    titulo: 'Concierto de jazz',
    descripcion: 'Música en vivo',
    categoria: 'musica',
    etiquetas: ['jazz'],
    startsAt: '2026-12-20T20:00:00.000Z',
    endsAt: '2026-12-20T22:00:00.000Z',
    zonaHoraria: 'America/Santiago',
    lugar: 'Teatro Municipal',
    latitude: null,
    longitude: null,
    estado: 'publicado',
    visibilidad: 'publico',
    cupo: 50,
    provider: null,
    externalId: null,
    version: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    miAsistencia: 'asistire',
    asistentesConfirmados: 5,
    pendingSync: false,
  },
  {
    id: 'ev-2',
    remoteId: 2,
    ownerId: 1,
    titulo: 'Reunión vecinal',
    descripcion: 'Agenda del barrio',
    categoria: 'comunidad',
    etiquetas: ['barrio'],
    startsAt: '2026-12-22T18:00:00.000Z',
    endsAt: '2026-12-22T19:00:00.000Z',
    zonaHoraria: 'America/Santiago',
    lugar: 'Sede social',
    latitude: null,
    longitude: null,
    estado: 'borrador',
    visibilidad: 'privado',
    cupo: null,
    provider: null,
    externalId: null,
    version: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    miAsistencia: null,
    asistentesConfirmados: 0,
    pendingSync: false,
  },
];

describe('EventListScreen', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await clearSession();
    setOnline(false);
    await saveSession('jwt-1', { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'free' });
    await saveStoredEvents(SAMPLE_EVENTS);
  });

  afterEach(() => {
    setOnline(true);
  });

  it('renderiza los eventos y filtra por texto y por estado', async () => {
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

    await waitFor(() => {
      expect(screen.getByText('Concierto de jazz')).toBeTruthy();
      expect(screen.getByText('Reunión vecinal')).toBeTruthy();
    });

    // Abrir selector de estado y filtrar por borrador
    await fireEvent.press(screen.getByTestId('filter-status-trigger'));
    await fireEvent.press(screen.getByTestId('filter-status-borrador'));
    await waitFor(() => {
      expect(screen.queryByText('Concierto de jazz')).toBeNull();
      expect(screen.getByText('Reunión vecinal')).toBeTruthy();
    });

    // Volver a todos y buscar por texto
    await fireEvent.press(screen.getByTestId('filter-status-todos'));
    await fireEvent.changeText(screen.getByTestId('events-search-input'), 'jazz');
    await waitFor(() => {
      expect(screen.getByText('Concierto de jazz')).toBeTruthy();
      expect(screen.queryByText('Reunión vecinal')).toBeNull();
    });

    // Limpiar búsqueda y filtrar por participación (Asistiré)
    await fireEvent.press(screen.getByTestId('events-search-clear'));
    await fireEvent.press(screen.getByTestId('filter-scope-asistire'));
    await waitFor(() => {
      expect(screen.getByText('Concierto de jazz')).toBeTruthy();
      expect(screen.queryByText('Reunión vecinal')).toBeNull();
    });

    // Desplegar panel de fechas inline
    await fireEvent.press(screen.getByTestId('filter-dates-button'));
    expect(screen.getByTestId('filter-date-from')).toBeTruthy();
    expect(screen.getByTestId('filter-date-to')).toBeTruthy();
  });
});
