import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PaperProvider } from 'react-native-paper';
import { AuthProvider } from '../src/context/AuthContext';
import { EventsProvider } from '../src/context/EventsContext';
import { PreferencesProvider } from '../src/context/PreferencesContext';
import { EventFormScreen } from '../src/screens/EventFormScreen';
import { setOnline } from '../src/services/network';
import { clearSession, saveSession } from '../src/services/session';
import { saveStoredEvents } from '../src/services/storage';
import { normalTheme } from '../src/theme/theme';

const mockGoBack = jest.fn();

describe('EventFormScreen', () => {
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

  it('muestra validaciones en línea si falta el título o el rango de fechas es inválido', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      text: async () => JSON.stringify({ items: [], total: 0, page: 1, limit: 50, user: { id: 1, nombre: 'Luis', email: 'luis@cl.cl', plan: 'free' }, preferencias: {} }),
    })) as unknown as typeof fetch;

    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <EventsProvider>
              <EventFormScreen
                navigation={{ goBack: mockGoBack } as never}
                route={{ key: 'EventForm', name: 'EventForm', params: undefined } as never}
              />
            </EventsProvider>
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );

    await fireEvent.changeText(screen.getByTestId('event-start-input'), '2026-12-25 18:00');
    await fireEvent.changeText(screen.getByTestId('event-end-input'), '2026-12-25 16:00');
    await fireEvent.press(screen.getByTestId('event-form-submit'));

    await waitFor(() => {
      expect(screen.getByText('El título debe tener entre 1 y 120 caracteres.')).toBeTruthy();
      expect(
        screen.getByText('La fecha de término debe ser posterior a la fecha de inicio.')
      ).toBeTruthy();
    });
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('envía un evento válido a la API y regresa a la lista', async () => {
    const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/events') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              event: {
                id: 99,
                ownerId: 1,
                clientId: body.clientId,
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
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <EventsProvider>
              <EventFormScreen
                navigation={{ goBack: mockGoBack } as never}
                route={{ key: 'EventForm', name: 'EventForm', params: undefined } as never}
              />
            </EventsProvider>
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );

    await waitFor(() => expect(screen.getByTestId('event-title-input')).toBeTruthy());

    await fireEvent.changeText(screen.getByTestId('event-title-input'), 'Taller de cerámica');
    await fireEvent.changeText(screen.getByTestId('event-start-input'), '2026-12-26 10:00');
    await fireEvent.changeText(screen.getByTestId('event-end-input'), '2026-12-26 12:00');
    await fireEvent.press(screen.getByTestId('event-form-submit'));

    await waitFor(() => {
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
  });

  it('permite crear y publicar un evento seleccionando estado Publicado', async () => {
    const statusCalls: Array<{ url: string; body: unknown }> = [];
    const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/events/99/status') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        statusCalls.push({ url, body });
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              event: {
                id: 99,
                ownerId: 1,
                clientId: 'cid-1',
                titulo: 'Charla abierta',
                descripcion: '',
                categoria: 'general',
                etiquetas: [],
                startsAt: '2026-12-26T10:00:00.000Z',
                endsAt: '2026-12-26T12:00:00.000Z',
                zonaHoraria: 'America/Santiago',
                lugar: null,
                latitude: null,
                longitude: null,
                estado: body.estado,
                visibilidad: 'privado',
                cupo: null,
                provider: null,
                externalId: null,
                version: 2,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                miAsistencia: null,
                asistentesConfirmados: 0,
              },
            }),
        };
      }
      if (url.endsWith('/events') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              event: {
                id: 99,
                ownerId: 1,
                clientId: body.clientId,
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
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <EventsProvider>
              <EventFormScreen
                navigation={{ goBack: mockGoBack } as never}
                route={{ key: 'EventForm', name: 'EventForm', params: undefined } as never}
              />
            </EventsProvider>
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );

    await waitFor(() => expect(screen.getByTestId('form-status-publicado')).toBeTruthy());

    await fireEvent.changeText(screen.getByTestId('event-title-input'), 'Charla abierta');
    await fireEvent.changeText(screen.getByTestId('event-start-input'), '2026-12-26 10:00');
    await fireEvent.changeText(screen.getByTestId('event-end-input'), '2026-12-26 12:00');
    await fireEvent.press(screen.getByTestId('form-status-publicado'));
    await fireEvent.press(screen.getByTestId('event-form-submit'));

    await waitFor(() => {
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
    expect(statusCalls).toHaveLength(1);
    expect(statusCalls[0].body).toEqual({ estado: 'publicado' });
  });

  it('en modo editar muestra las 2 opciones Borrador y Publicado y aplica el cambio al guardar', async () => {
    setOnline(false);
    await saveStoredEvents([
      {
        id: 'ev-edit-1',
        remoteId: 77,
        ownerId: 1,
        titulo: 'Reunión inicial',
        descripcion: 'Detalle',
        categoria: 'general',
        etiquetas: [],
        startsAt: '2026-12-26T10:00:00.000Z',
        endsAt: '2026-12-26T12:00:00.000Z',
        zonaHoraria: 'America/Santiago',
        lugar: null,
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
    ]);

    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <EventsProvider>
              <EventFormScreen
                navigation={{ goBack: mockGoBack } as never}
                route={
                  {
                    key: 'EventForm',
                    name: 'EventForm',
                    params: { eventId: 'ev-edit-1' },
                  } as never
                }
              />
            </EventsProvider>
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );

    await waitFor(() => expect(screen.getByDisplayValue('Reunión inicial')).toBeTruthy());
    expect(screen.getByTestId('form-status-borrador')).toBeTruthy();
    expect(screen.getByTestId('form-status-publicado')).toBeTruthy();
    expect(screen.queryByTestId('form-status-cancelado')).toBeNull();
    expect(screen.queryByTestId('form-status-finalizado')).toBeNull();

    await fireEvent.press(screen.getByTestId('form-status-publicado'));
    await fireEvent.press(screen.getByTestId('event-form-submit'));

    await waitFor(() => {
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
  });
});
