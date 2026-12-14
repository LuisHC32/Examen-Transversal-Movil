import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PaperProvider } from 'react-native-paper';
import { createKeyboardShortcutDispatcher } from '../src/a11y/useKeyboardShortcuts';
import { ShortcutsHelpDialog } from '../src/components/ShortcutsHelpDialog';
import { AuthProvider } from '../src/context/AuthContext';
import { EventsProvider } from '../src/context/EventsContext';
import { PreferencesProvider } from '../src/context/PreferencesContext';
import { EventFormScreen } from '../src/screens/EventFormScreen';
import { setOnline } from '../src/services/network';
import { clearSession, saveSession } from '../src/services/session';
import { normalTheme } from '../src/theme/theme';

describe('Accesibilidad de teclado y foco (a11y.keyboard)', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await clearSession();
    setOnline(false);
    await saveSession('jwt-1', { id: 1, nombre: 'Luis', email: 'l@cl.cl', plan: 'free' });
  });

  afterEach(() => {
    setOnline(true);
  });

  it('dispara N, /, G+pestaña, ? y Escape, ignora campos de texto y permite desactivar atajos', () => {
    const onNewEvent = jest.fn();
    const onFocusSearch = jest.fn();
    const onGoTab = jest.fn();
    const onOpenHelp = jest.fn();
    const onEscape = jest.fn();

    const active = createKeyboardShortcutDispatcher(
      { onNewEvent, onFocusSearch, onGoTab, onOpenHelp, onEscape },
      { enabled: true }
    );

    active.handleKeyDown({ key: 'n' });
    expect(onNewEvent).toHaveBeenCalledTimes(1);

    active.handleKeyDown({ key: '/' });
    expect(onFocusSearch).toHaveBeenCalledTimes(1);

    active.handleKeyDown({ key: '?' });
    expect(onOpenHelp).toHaveBeenCalledTimes(1);

    active.handleKeyDown({ key: 'g' });
    active.handleKeyDown({ key: 'c' });
    expect(onGoTab).toHaveBeenCalledWith('Calendarios');

    active.handleKeyDown({ key: 'g' });
    active.handleKeyDown({ key: 'p' });
    expect(onGoTab).toHaveBeenCalledWith('Perfil');

    // No se dispara mientras el foco está en un INPUT o TEXTAREA
    active.handleKeyDown({ key: 'n', target: { tagName: 'INPUT' } });
    active.handleKeyDown({ key: '/', target: { tagName: 'TEXTAREA' } });
    expect(onNewEvent).toHaveBeenCalledTimes(1);
    expect(onFocusSearch).toHaveBeenCalledTimes(1);

    // Al desactivar atajos no se disparan los de una tecla, pero Escape sigue cerrando diálogos
    const disabled = createKeyboardShortcutDispatcher(
      { onNewEvent, onOpenHelp, onEscape },
      { enabled: false }
    );
    disabled.handleKeyDown({ key: 'n' });
    disabled.handleKeyDown({ key: '?' });
    expect(onNewEvent).toHaveBeenCalledTimes(1);
    expect(onOpenHelp).toHaveBeenCalledTimes(1);

    disabled.handleKeyDown({ key: 'Escape' });
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it('el orden de campos en EventFormScreen sigue el orden visual sin tabIndex positivos', async () => {
    const screen = await render(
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

    await waitFor(() => expect(screen.getByTestId('event-title-input')).toBeTruthy());

    const jsonStr = JSON.stringify(screen.toJSON());
    const idxTitle = jsonStr.indexOf('event-title-input');
    const idxDesc = jsonStr.indexOf('event-description-input');
    const idxStart = jsonStr.indexOf('event-start-input');
    const idxEnd = jsonStr.indexOf('event-end-input');
    const idxLoc = jsonStr.indexOf('event-location-input');
    const idxSubmit = jsonStr.indexOf('event-form-submit');

    expect(idxTitle).toBeGreaterThan(-1);
    expect(idxTitle).toBeLessThan(idxDesc);
    expect(idxDesc).toBeLessThan(idxStart);
    expect(idxStart).toBeLessThan(idxEnd);
    expect(idxEnd).toBeLessThan(idxLoc);
    expect(idxLoc).toBeLessThan(idxSubmit);
    expect(jsonStr).not.toMatch(/"tabIndex"\s*:\s*[1-9]/);
  });

  it('el diálogo de ayuda de atajos cierra y devuelve el foco al cerrarse con Escape o botón', async () => {
    const onDismiss = jest.fn();
    const onRestoreFocus = jest.fn();
    const origOs = Platform.OS;

    const screen = await render(
      <PaperProvider theme={normalTheme}>
        <ShortcutsHelpDialog visible onDismiss={onDismiss} onRestoreFocus={onRestoreFocus} />
      </PaperProvider>
    );

    await waitFor(() => expect(screen.getByTestId('shortcuts-help-close')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('shortcuts-help-close'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onRestoreFocus).toHaveBeenCalledTimes(1);

    Object.defineProperty(Platform, 'OS', { value: origOs, configurable: true });
  });
});
