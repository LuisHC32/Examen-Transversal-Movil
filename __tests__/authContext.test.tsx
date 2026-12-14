import React from 'react';
import { Text, View } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { PreferencesProvider } from '../src/context/PreferencesContext';
import { AppButton } from '../src/components/AppButton';
import { clearSession } from '../src/services/session';
import { setOnline } from '../src/services/network';
import { PaperProvider } from 'react-native-paper';
import { normalTheme } from '../src/theme/theme';

function Harness() {
  const { user, loading, login, logout } = useAuth();
  if (loading) return <Text testID="status">cargando</Text>;
  return (
    <View>
      <Text testID="user-name">{user ? user.nombre : 'anonimo'}</Text>
      <AppButton
        label="Entrar"
        testID="btn-login"
        onPress={() => {
          void login('ana@ejemplo.cl', 'Password123!');
        }}
      />
      <AppButton
        label="Salir"
        testID="btn-logout"
        onPress={() => {
          void logout();
        }}
      />
    </View>
  );
}

function renderWithProviders() {
  return render(
    <PreferencesProvider>
      <PaperProvider theme={normalTheme}>
        <AuthProvider>
          <Harness />
        </AuthProvider>
      </PaperProvider>
    </PreferencesProvider>
  );
}

describe('AuthContext', () => {
  const originalFetch = global.fetch;

  beforeEach(async () => {
    jest.clearAllMocks();
    await clearSession();
    setOnline(true);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('guarda el token en SecureStore al iniciar sesión y lo borra al cerrar sesión', async () => {
    global.fetch = jest.fn(async (url: string) => {
      if (url.includes('/auth/login')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () =>
            JSON.stringify({
              token: 'jwt-sesion-1',
              user: { id: 7, nombre: 'Ana Torres', email: 'ana@ejemplo.cl', plan: 'free' },
            }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () => JSON.stringify({ preferencias: {} }),
      };
    }) as unknown as typeof fetch;

    const screen = await renderWithProviders();
    await waitFor(() => expect(screen.getByTestId('user-name').props.children).toBe('anonimo'));

    await fireEvent.press(screen.getByTestId('btn-login'));

    await waitFor(() => expect(screen.getByTestId('user-name').props.children).toBe('Ana Torres'));
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('auth-token', 'jwt-sesion-1');

    await fireEvent.press(screen.getByTestId('btn-logout'));
    await waitFor(() => expect(screen.getByTestId('user-name').props.children).toBe('anonimo'));
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('auth-token');
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('auth-user');
  });

  it('usa el usuario guardado en SecureStore si la app inicia sin conexión', async () => {
    setOnline(false);
    await SecureStore.setItemAsync('auth-token', 'jwt-guardado');
    await SecureStore.setItemAsync(
      'auth-user',
      JSON.stringify({ id: 9, nombre: 'Usuario Offline', email: 'off@ejemplo.cl', plan: 'premium' })
    );

    const mockFetch = jest.fn();
    global.fetch = mockFetch as unknown as typeof fetch;

    const screen = await renderWithProviders();
    await waitFor(() =>
      expect(screen.getByTestId('user-name').props.children).toBe('Usuario Offline')
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
