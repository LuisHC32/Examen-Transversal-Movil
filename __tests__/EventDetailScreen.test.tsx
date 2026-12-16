import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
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

  it('muestra el botón Cambiar estado en Gestión del evento arriba de Editar, con ancho completo, y el selector RSVP', async () => {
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

    // No aparece en la tarjeta "Estado y visibilidad", sino en "Gestión del evento" arriba de Editar
    const statusCard = screen.getByLabelText('Estado y visibilidad');
    expect(within(statusCard).queryByTestId('detail-status-button')).toBeNull();

    const managementCard = screen.getByLabelText('Gestión del evento');
    const statusBtn = within(managementCard).getByTestId('detail-status-button');
    const editBtn = within(managementCard).getByTestId('detail-edit-button');
    const deleteBtn = within(managementCard).getByTestId('detail-delete-button');
    expect(statusBtn).toBeTruthy();
    expect(editBtn).toBeTruthy();
    expect(deleteBtn).toBeTruthy();
    expect(StyleSheet.flatten(statusBtn.props.style).width).toBe('100%');

    const managementButtons = within(managementCard).getAllByRole('button');
    expect(managementButtons[0].props.testID).toBe('detail-status-button');
    expect(managementButtons[1].props.testID).toBe('detail-edit-button');

    // Selector RSVP está presente
    expect(screen.getByTestId('rsvp-asistire')).toBeTruthy();
    expect(screen.getByTestId('rsvp-quizas')).toBeTruthy();
    expect(screen.getByTestId('rsvp-no_asistire')).toBeTruthy();
  });

  it('oculta Cambiar estado y Editar cuando el evento está en un estado final sin transiciones', async () => {
    await saveStoredEvents([{ ...EVENT_DRAFT, estado: 'cancelado' }]);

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
    expect(screen.queryByTestId('detail-status-button')).toBeNull();
    expect(screen.queryByTestId('detail-edit-button')).toBeNull();
    expect(screen.getByTestId('detail-delete-button')).toBeTruthy();
  });

  it('en evento publicado futuro muestra todas las transiciones permitidas y deshabilita con motivo las bloqueadas por horario', async () => {
    const farStart = new Date(Date.now() + 5 * 3600 * 1000).toISOString();
    const farEnd = new Date(Date.now() + 7 * 3600 * 1000).toISOString();
    await saveStoredEvents([
      { ...EVENT_DRAFT, estado: 'publicado', startsAt: farStart, endsAt: farEnd },
    ]);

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

    await waitFor(() => expect(screen.getByTestId('detail-status-button')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('detail-status-button'));

    await waitFor(() => {
      expect(screen.getByTestId('transition-to-borrador')).toBeTruthy();
      expect(screen.getByTestId('transition-to-suspendido')).toBeTruthy();
      expect(screen.getByTestId('transition-to-en_curso')).toBeTruthy();
      expect(screen.getByTestId('transition-to-cancelado')).toBeTruthy();
      expect(screen.getByTestId('transition-to-finalizado')).toBeTruthy();
    });

    // en_curso y finalizado están deshabilitados por la regla de tiempo y muestran el motivo
    expect(screen.getByTestId('transition-to-en_curso').props.accessibilityState?.disabled).toBe(
      true
    );
    expect(screen.getByTestId('transition-reason-en_curso')).toBeTruthy();
    expect(screen.getByTestId('transition-to-finalizado').props.accessibilityState?.disabled).toBe(
      true
    );
    expect(screen.getByTestId('transition-reason-finalizado')).toBeTruthy();
    expect(
      screen.getByTestId('transition-to-suspendido').props.accessibilityState?.disabled
    ).toBeFalsy();
  });

  it('muestra solo transiciones válidas para eventos en curso al abrir Cambiar estado', async () => {
    const pastStart = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const futureEnd = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
    await saveStoredEvents([
      { ...EVENT_DRAFT, estado: 'en_curso', startsAt: pastStart, endsAt: futureEnd },
    ]);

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

    await waitFor(() => expect(screen.getByTestId('detail-status-button')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('detail-status-button'));

    await waitFor(() => {
      expect(screen.getByTestId('transition-to-suspendido')).toBeTruthy();
      expect(screen.getByTestId('transition-to-cancelado')).toBeTruthy();
      expect(screen.getByTestId('transition-to-finalizado')).toBeTruthy();
      expect(screen.queryByTestId('transition-to-borrador')).toBeNull();
      expect(screen.queryByTestId('transition-to-publicado')).toBeNull();
    });
  });

  it('en un evento suspendido muestra Reanudar, bloquea RSVP y permite reanudar a Publicado', async () => {
    const farStart = new Date(Date.now() + 5 * 3600 * 1000).toISOString();
    const farEnd = new Date(Date.now() + 7 * 3600 * 1000).toISOString();
    await saveStoredEvents([
      { ...EVENT_DRAFT, estado: 'suspendido', startsAt: farStart, endsAt: farEnd },
    ]);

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

    await waitFor(() => expect(screen.getByTestId('detail-resume-button')).toBeTruthy());
    expect(
      screen.getByText('Este evento está suspendido y no acepta confirmaciones de asistencia.')
    ).toBeTruthy();
    expect(screen.getByTestId('rsvp-asistire').props.accessibilityState?.disabled).toBe(true);

    // Abrir Cambiar estado muestra publicado, en_curso (deshabilitado) y cancelado, nunca borrador ni finalizado
    await fireEvent.press(screen.getByTestId('detail-status-button'));
    await waitFor(() => {
      expect(screen.getByTestId('transition-to-publicado')).toBeTruthy();
      expect(screen.getByTestId('transition-to-en_curso')).toBeTruthy();
      expect(screen.getByTestId('transition-to-cancelado')).toBeTruthy();
      expect(screen.queryByTestId('transition-to-borrador')).toBeNull();
      expect(screen.queryByTestId('transition-to-finalizado')).toBeNull();
    });

    // Presionar Reanudar cambia el estado a publicado
    await fireEvent.press(screen.getByTestId('detail-resume-button'));
    await waitFor(() => {
      expect(screen.getByTestId('detail-status-publicado')).toBeTruthy();
    });
  });

  it('permite alternar Estado (Borrador/Publicado) y Visibilidad (Privado/Público) en el detalle', async () => {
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
