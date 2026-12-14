import React from 'react';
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

  it('solicita código de recuperación y muestra respuesta genérica', async () => {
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

    await fireEvent.changeText(screen.getByTestId('forgot-email'), 'elena@ejemplo.cl');
    await fireEvent.press(screen.getByTestId('forgot-submit'));

    await waitFor(() => {
      expect(
        screen.getByText('Si el correo está registrado, recibirás un código de recuperación.')
      ).toBeTruthy();
    });
  });

  it('valida código de 6 dígitos y actualiza la contraseña correctamente', async () => {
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
                params: { email: 'elena@ejemplo.cl' },
              } as never
            }
          />
        </PaperProvider>
      </PreferencesProvider>
    );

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
