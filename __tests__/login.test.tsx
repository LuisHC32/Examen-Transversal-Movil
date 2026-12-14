import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { PaperProvider } from 'react-native-paper';
import { AuthProvider } from '../src/context/AuthContext';
import { PreferencesProvider } from '../src/context/PreferencesContext';
import { LoginScreen } from '../src/screens/LoginScreen';
import { clearSession } from '../src/services/session';
import { normalTheme } from '../src/theme/theme';

const mockNavigate = jest.fn();
const mockNavigation = { navigate: mockNavigate } as never;
const mockRoute = { key: 'Login', name: 'Login', params: undefined } as never;

describe('LoginScreen', () => {
  const originalFetch = global.fetch;

  beforeEach(async () => {
    jest.clearAllMocks();
    await clearSession();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('valida campos vacíos y muestra errores en español', async () => {
    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <LoginScreen navigation={mockNavigation} route={mockRoute} />
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );

    await fireEvent.press(screen.getByTestId('login-submit'));

    await waitFor(() => {
      expect(screen.getByText('Ingresa un correo electrónico válido.')).toBeTruthy();
      expect(screen.getByText('Ingresa tu contraseña.')).toBeTruthy();
    });
  });

  it('muestra el error de credenciales incorrectas retornado por la API', async () => {
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 401,
      headers: { get: () => 'application/json' },
      text: async () => JSON.stringify({ error: 'Email o contraseña incorrectos' }),
    })) as unknown as typeof fetch;

    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <LoginScreen navigation={mockNavigation} route={mockRoute} />
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );

    await fireEvent.changeText(screen.getByTestId('login-email'), 'ana@ejemplo.cl');
    await fireEvent.changeText(screen.getByTestId('login-password'), 'clave-erronea');
    await fireEvent.press(screen.getByTestId('login-submit'));

    await waitFor(() => {
      expect(screen.getByText('Email o contraseña incorrectos')).toBeTruthy();
    });
  });
});
