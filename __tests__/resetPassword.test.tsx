import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { PaperProvider } from 'react-native-paper';
import { PreferencesProvider } from '../src/context/PreferencesContext';
import { ForgotPasswordScreen } from '../src/screens/ForgotPasswordScreen';
import { ResetPasswordScreen } from '../src/screens/ResetPasswordScreen';
import { normalTheme } from '../src/theme/theme';

const mockNavigate = jest.fn();

describe('Flujo de recuperación y nueva contraseña', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('navega automáticamente a ResetPassword con correo y mensaje al enviar el código y expone enlaces accesibles', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      text: async () =>
        JSON.stringify({
          message: 'Si el correo está registrado, recibirás un código de recuperación.',
        }),
    })) as unknown as typeof fetch;

    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <ForgotPasswordScreen
            navigation={{ navigate: mockNavigate } as never}
            route={{ key: 'Forgot', name: 'ForgotPassword', params: undefined } as never}
          />
        </PaperProvider>
      </PreferencesProvider>
    );

    // Encabezado accesible y ausencia del botón antiguo con borde
    const heading = screen.getByRole('header');
    expect(heading.props.children).toBe('Recuperar contraseña');
    expect(screen.queryByText('Ya tengo un código')).toBeNull();

    // Enlace "¿Ya tienes un código?" con rol link y área táctil >= 48 dp
    const haveCodeLink = screen.getByTestId('forgot-have-code');
    expect(haveCodeLink.props.accessibilityRole).toBe('link');
    expect(StyleSheet.flatten(haveCodeLink.props.style).minHeight).toBeGreaterThanOrEqual(48);

    // Enlace inferior "Volver a iniciar sesión" con rol link y área táctil >= 48 dp
    const backLoginLink = screen.getByTestId('forgot-go-login');
    expect(backLoginLink.props.accessibilityRole).toBe('link');
    expect(StyleSheet.flatten(backLoginLink.props.style).minHeight).toBeGreaterThanOrEqual(48);

    await fireEvent.press(backLoginLink);
    expect(mockNavigate).toHaveBeenCalledWith('Login');
    mockNavigate.mockClear();

    await fireEvent.changeText(screen.getByTestId('forgot-email'), 'elena@ejemplo.cl');
    await fireEvent.press(haveCodeLink);
    expect(mockNavigate).toHaveBeenCalledWith('ResetPassword', { email: 'elena@ejemplo.cl' });
    mockNavigate.mockClear();

    await fireEvent.press(screen.getByTestId('forgot-submit'));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('ResetPassword', {
        email: 'elena@ejemplo.cl',
        infoMessage: 'Si el correo está registrado, recibirás un código de recuperación.',
      });
    });
  });

  it('permanece en ForgotPasswordScreen y muestra el error si el correo es inválido o falla el envío', async () => {
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 500,
      headers: { get: () => 'application/json' },
      text: async () => JSON.stringify({ error: 'Servicio temporalmente no disponible.' }),
    })) as unknown as typeof fetch;

    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <ForgotPasswordScreen
            navigation={{ navigate: mockNavigate } as never}
            route={{ key: 'Forgot', name: 'ForgotPassword', params: undefined } as never}
          />
        </PaperProvider>
      </PreferencesProvider>
    );

    // Correo inválido -> muestra error y no navega
    await fireEvent.changeText(screen.getByTestId('forgot-email'), 'correo-invalido');
    await fireEvent.press(screen.getByTestId('forgot-submit'));
    await waitFor(() => {
      expect(screen.getByText('Ingresa un correo electrónico válido.')).toBeTruthy();
    });
    expect(mockNavigate).not.toHaveBeenCalled();

    // Error del servidor -> permanece en la pantalla y muestra el error
    await fireEvent.changeText(screen.getByTestId('forgot-email'), 'elena@ejemplo.cl');
    await fireEvent.press(screen.getByTestId('forgot-submit'));
    await waitFor(() => {
      expect(screen.getByText('Servicio temporalmente no disponible.')).toBeTruthy();
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('muestra el mensaje de confirmación recibido, valida el código de 6 dígitos y actualiza la contraseña correctamente', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      text: async () => JSON.stringify({ message: 'Contraseña actualizada correctamente.' }),
    })) as unknown as typeof fetch;

    const screen = await render(
      <PreferencesProvider>
        <PaperProvider theme={normalTheme}>
          <ResetPasswordScreen
            navigation={{ navigate: mockNavigate } as never}
            route={
              {
                key: 'Reset',
                name: 'ResetPassword',
                params: {
                  email: 'elena@ejemplo.cl',
                  infoMessage: 'Si el correo está registrado, recibirás un código de recuperación.',
                },
              } as never
            }
          />
        </PaperProvider>
      </PreferencesProvider>
    );

    // Encabezado accesible, etiqueta del campo, correo precargado y mensaje de confirmación visible arriba
    const heading = screen.getByRole('header');
    expect(heading.props.children).toBe('Nueva contraseña');
    expect(screen.getByTestId('reset-password').props.accessibilityLabel).toBe('Nueva contraseña');
    expect(screen.getByDisplayValue('elena@ejemplo.cl')).toBeTruthy();
    expect(
      screen.getByText('Si el correo está registrado, recibirás un código de recuperación.')
    ).toBeTruthy();

    // Enlace "¿Ya tienes cuenta? Inicia sesión" accesible y funcional
    const backLoginLink = screen.getByTestId('reset-go-login');
    expect(backLoginLink.props.accessibilityLabel).toBe('¿Ya tienes cuenta? Inicia sesión');
    expect(backLoginLink.props.accessibilityRole).toBe('link');
    expect(StyleSheet.flatten(backLoginLink.props.style).minHeight).toBeGreaterThanOrEqual(48);
    await fireEvent.press(backLoginLink);
    expect(mockNavigate).toHaveBeenCalledWith('Login');

    await fireEvent.changeText(screen.getByTestId('reset-code'), '123');
    await fireEvent.changeText(screen.getByTestId('reset-password'), 'corta');
    await fireEvent.press(screen.getByTestId('reset-submit'));

    await waitFor(() => {
      expect(screen.getByText('Ingresa el código de 6 dígitos.')).toBeTruthy();
      expect(screen.getByText('La contraseña debe tener al menos 8 caracteres.')).toBeTruthy();
    });

    await fireEvent.changeText(screen.getByTestId('reset-code'), '654321');
    await fireEvent.changeText(screen.getByTestId('reset-password'), 'NuevaClave123!');
    await fireEvent.press(screen.getByTestId('reset-submit'));

    await waitFor(() => {
      expect(
        screen.getByText('Contraseña actualizada correctamente. Ya puedes iniciar sesión.')
      ).toBeTruthy();
    });
  });
});
