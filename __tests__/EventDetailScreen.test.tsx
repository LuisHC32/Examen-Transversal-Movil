import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PaperProvider } from 'react-native-paper';
import { AuthProvider } from '../src/context/AuthContext';
import { EventsProvider } from '../src/context/EventsContext';
import { PreferencesProvider } from '../src/context/PreferencesContext';
import { EventDetailScreen } from '../src/screens/EventDetailScreen';
import { setOnline } from '../src/services/network';
import { clearSession, saveSession } from '../src/services/session';
import { saveStoredEvents } from '../src/services/storage';
import { normalTheme } from '../src/theme/theme';
import type { LocalEvent } from '../src/types/Event';

const EVENT_DRAFT: LocalEvent = {
  id: 'ev-10',
  remoteId: 10,
  ownerId: 1,
  titulo: 'Seminario de tecnología',
  descripcion: 'Charlas abiertas',
  categoria: 'educacion',
  etiquetas: ['tech'],
  startsAt: '2026-12-28T14:00:00.000Z',
  endsAt: '2026-12-28T17:00:00.000Z',
  zonaHoraria: 'America/Santiago',
  lugar: 'Auditorio Norte',
  latitude: null,
  longitude: null,
  estado: 'borrador',
  visibilidad: 'publico',
  cupo: 30,
  provider: null,
  externalId: null,
  version: 1,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  miAsistencia: null,
  asistentesConfirmados: 0,
  pendingSync: false,
};

describe('EventDetailScreen', () => {
  const originalFetch = global.fetch;

  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    await clearSession();
    setOnline(false);
    await saveSession('jwt-1', { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'free' });
    await saveStoredEvents([EVENT_DRAFT]);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    setOnline(true);
  });

  it('muestra solo transiciones de estado válidas para borrador y el selector RSVP', async () => {
    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <EventsProvider>
              <EventDetailScreen
                navigation={{ navigate: jest.fn(), goBack: jest.fn() } as never}
                route={
                  {
                    key: 'EventDetail',
                    name: 'EventDetail',
                    params: { eventId: 'ev-10', remoteId: 10 },
                  } as never
                }
              />
            </EventsProvider>
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );

    await waitFor(() => expect(screen.getByText('Seminario de tecnología')).toBeTruthy());

    // Abrir diálogo de cambio de estado
    await fireEvent.press(screen.getByTestId('detail-status-button'));

    await waitFor(() => {
      // Desde borrador solo se permite publicado y cancelado
      expect(screen.getByTestId('transition-to-publicado')).toBeTruthy();
      expect(screen.getByTestId('transition-to-cancelado')).toBeTruthy();
      expect(screen.queryByTestId('transition-to-finalizado')).toBeNull();
      expect(screen.queryByTestId('transition-to-en_curso')).toBeNull();
    });

    // Selector RSVP está presente
    expect(screen.getByTestId('rsvp-asistire')).toBeTruthy();
    expect(screen.getByTestId('rsvp-quizas')).toBeTruthy();
    expect(screen.getByTestId('rsvp-no_asistire')).toBeTruthy();
  });

  it('permite alternar Estado (Borrador/Publicado) y Visibilidad (Privado/Público) desde la tarjeta superior', async () => {
    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <EventsProvider>
              <EventDetailScreen
                navigation={{ navigate: jest.fn(), goBack: jest.fn() } as never}
                route={
                  {
                    key: 'EventDetail',
                    name: 'EventDetail',
                    params: { eventId: 'ev-10', remoteId: 10 },
                  } as never
                }
              />
            </EventsProvider>
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );

    await waitFor(() => expect(screen.getByTestId('detail-status-publicado')).toBeTruthy());
    expect(screen.getByTestId('detail-status-borrador').props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId('detail-vis-publico').props.accessibilityState.selected).toBe(true);

    await fireEvent.press(screen.getByTestId('detail-status-publicado'));
    await waitFor(() => {
      expect(screen.getByTestId('detail-status-publicado').props.accessibilityState.selected).toBe(
        true
      );
    });

    await fireEvent.press(screen.getByTestId('detail-vis-privado'));
    await waitFor(() => {
      expect(screen.getByTestId('detail-vis-privado').props.accessibilityState.selected).toBe(true);
    });
  });
});
