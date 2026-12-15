import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { PaperProvider } from 'react-native-paper';
import { AuthProvider } from '../src/context/AuthContext';
import { PreferencesProvider } from '../src/context/PreferencesContext';
import { LoginScreen } from '../src/screens/LoginScreen';
import { RegisterScreen } from '../src/screens/RegisterScreen';
import { clearSession } from '../src/services/session';
import { normalTheme } from '../src/theme/theme';

const mockNavigate = jest.fn();
const mockNavigation = { navigate: mockNavigate } as never;
const mockLoginRoute = { key: 'Login', name: 'Login', params: undefined } as never;
const mockRegisterRoute = { key: 'Register', name: 'Register', params: undefined } as never;

describe('LoginScreen y RegisterScreen', () => {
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
            <LoginScreen navigation={mockNavigation} route={mockLoginRoute} />
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );

    expect(screen.getByText('Agéndate')).toBeTruthy();
    expect(screen.getByText('Inicia sesión en tu cuenta')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('login-submit'));

    await waitFor(() => {
      expect(screen.getByText('Ingresa un correo electrónico válido.')).toBeTruthy();
      expect(screen.getByText('Ingresa tu contraseña.')).toBeTruthy();
    });
  });

  it('permite mostrar y ocultar la contraseña y navegar a registro y recuperación', async () => {
    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <LoginScreen navigation={mockNavigation} route={mockLoginRoute} />
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );

    const passwordInput = screen.getByTestId('login-password');
    const toggleBtn = screen.getByTestId('login-toggle-password');

    expect(passwordInput.props.secureTextEntry).toBe(true);
    expect(toggleBtn.props.accessibilityLabel).toBe('Mostrar contraseña');

    await fireEvent.press(toggleBtn);
    expect(screen.getByTestId('login-password').props.secureTextEntry).toBe(false);
    expect(screen.getByTestId('login-toggle-password').props.accessibilityLabel).toBe(
      'Ocultar contraseña'
    );

    await fireEvent.press(screen.getByTestId('login-forgot'));
    expect(mockNavigate).toHaveBeenCalledWith('ForgotPassword');

    await fireEvent.press(screen.getByTestId('login-go-register'));
    expect(mockNavigate).toHaveBeenCalledWith('Register');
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
            <LoginScreen navigation={mockNavigation} route={mockLoginRoute} />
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

  it('RegisterScreen muestra diseño Agéndate, valida campos y alterna contraseña', async () => {
    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <AuthProvider>
            <RegisterScreen navigation={mockNavigation} route={mockRegisterRoute} />
          </AuthProvider>
        </PaperProvider>
      </PreferencesProvider>
    );

    expect(screen.getByText('Agéndate')).toBeTruthy();
    expect(screen.getByText('Crea tu cuenta')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('register-submit'));
    await waitFor(() => {
      expect(screen.getByText('Ingresa tu nombre completo.')).toBeTruthy();
      expect(screen.getByText('Ingresa un correo electrónico válido.')).toBeTruthy();
      expect(screen.getByText('La contraseña debe tener al menos 8 caracteres.')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('register-toggle-password'));
    expect(screen.getByTestId('register-password').props.secureTextEntry).toBe(false);

    await fireEvent.press(screen.getByTestId('register-go-login'));
    expect(mockNavigate).toHaveBeenCalledWith('Login');
  });
});
