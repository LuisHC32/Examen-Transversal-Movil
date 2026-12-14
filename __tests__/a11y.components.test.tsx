import React from 'react';
import { StyleSheet } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PaperProvider } from 'react-native-paper';
import { AppButton } from '../src/components/AppButton';
import { AppText } from '../src/components/AppText';
import { LiveRegion } from '../src/components/LiveRegion';
import { AuthProvider } from '../src/context/AuthContext';
import { EventsProvider } from '../src/context/EventsContext';
import { PreferencesProvider } from '../src/context/PreferencesContext';
import { EventDetailScreen } from '../src/screens/EventDetailScreen';
import { setOnline } from '../src/services/network';
import { clearSession, saveSession } from '../src/services/session';
import { saveStoredEvents } from '../src/services/storage';
import { createTheme, MIN_TOUCH, normalTheme } from '../src/theme/theme';

describe('Accesibilidad de componentes base (a11y.components)', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await clearSession();
    setOnline(false);
  });

  afterEach(() => {
    setOnline(true);
  });

  it('AppButton garantiza área táctil mínima de 44x44 y rol button', async () => {
    const screen = await render(
      <PaperProvider theme={normalTheme}>
        <AppButton label="Guardar" onPress={() => {}} testID="btn-touch" />
      </PaperProvider>
    );

    const btn = screen.getByTestId('btn-touch');
    expect(btn.props.accessibilityRole).toBe('button');
    expect(btn.props.accessibilityLabel).toBe('Guardar');

    const flatStyle = StyleSheet.flatten(btn.props.style);
    expect(flatStyle.minWidth).toBeGreaterThanOrEqual(MIN_TOUCH);
    expect(flatStyle.minHeight).toBeGreaterThanOrEqual(MIN_TOUCH);
  });

  it('AppText mantiene allowFontScaling activo y define maxFontSizeMultiplier (2 y 2.5 en muy grande)', async () => {
    const screenNormal = await render(
      <PaperProvider theme={normalTheme}>
        <AppText testID="txt-normal">Texto normal</AppText>
      </PaperProvider>
    );
    const tNormal = screenNormal.getByTestId('txt-normal');
    expect(tNormal.props.allowFontScaling).toBe(true);
    expect(tNormal.props.maxFontSizeMultiplier).toBe(2);

    const hugeTheme = createTheme({ altoContraste: false, escalaTexto: 'muy_grande' });
    const screenHuge = await render(
      <PaperProvider theme={hugeTheme}>
        <AppText testID="txt-huge">Texto muy grande</AppText>
      </PaperProvider>
    );
    const tHuge = screenHuge.getByTestId('txt-huge');
    expect(tHuge.props.allowFontScaling).toBe(true);
    expect(tHuge.props.maxFontSizeMultiplier).toBe(2.5);
  });

  it('LiveRegion define accessibilityLiveRegion correctamente', async () => {
    const screen = await render(
      <PaperProvider theme={normalTheme}>
        <LiveRegion message="Evento guardado" politeness="polite" visible testID="live-box" />
      </PaperProvider>
    );
    const box = screen.getByTestId('live-box');
    expect(box.props.accessibilityLiveRegion).toBe('polite');
  });

  it('el título del detalle con escala Muy grande no fuerza numberOfLines para evitar recortes', async () => {
    await saveSession('jwt-1', { id: 1, nombre: 'Luis', email: 'l@cl.cl', plan: 'free' });
    await saveStoredEvents([
      {
        id: 'ev-big',
        remoteId: 1,
        ownerId: 1,
        titulo: 'Título muy extenso para comprobar que nunca se recorta en la pantalla de detalle',
        descripcion: 'Detalle completo',
        categoria: 'cultura',
        etiquetas: [],
        startsAt: '2026-12-20T18:00:00.000Z',
        endsAt: '2026-12-20T20:00:00.000Z',
        zonaHoraria: 'America/Santiago',
        lugar: 'Centro Cultural',
        latitude: null,
        longitude: null,
        estado: 'publicado',
        visibilidad: 'publico',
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

    const hugeTheme = createTheme({ altoContraste: false, escalaTexto: 'muy_grande' });
    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={hugeTheme}>
          <AuthProvider>
            <EventsProvider>
              <EventDetailScreen
                navigation={{ navigate: jest.fn(), goBack: jest.fn(), push: jest.fn() } as never}
                route={
                  {
                    key: 'EventDetail',
                    name: 'EventDetail',
                    params: { eventId: 'ev-big', remoteId: 1 },
                  } as never
                }
              />
            </EventsProvider>
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );

    await waitFor(() => expect(screen.getByTestId('detail-title')).toBeTruthy());
    const titleNode = screen.getByTestId('detail-title');
    expect(titleNode.props.accessibilityRole).toBe('header');
    expect(titleNode.props.numberOfLines).toBeUndefined();
  });
});
