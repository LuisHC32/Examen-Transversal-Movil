import React from 'react';
import { Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PaperProvider } from 'react-native-paper';
import { AuthProvider } from '../src/context/AuthContext';
import { PreferencesProvider, usePreferences } from '../src/context/PreferencesContext';
import { ProfileScreen } from '../src/screens/ProfileScreen';
import { setOnline } from '../src/services/network';
import { loadLocalPreferences } from '../src/services/preferences';
import { clearSession, saveSession } from '../src/services/session';

const Tab = createBottomTabNavigator();

function DummyTab() {
  return null;
}

function ProbeAndProfile() {
  const { theme } = usePreferences();
  return (
    <PaperProvider theme={theme}>
      <View>
        <Text testID="active-contrast">{String(theme.custom.altoContraste)}</Text>
        <Text testID="active-scale">{theme.custom.escalaTexto}</Text>
      </View>
      <AuthProvider>
        <NavigationContainer>
          <Tab.Navigator>
            <Tab.Screen name="Perfil" component={ProfileScreen} />
            <Tab.Screen name="MisEventos" component={DummyTab} />
          </Tab.Navigator>
        </NavigationContainer>
      </AuthProvider>
    </PaperProvider>
  );
}

describe('Preferencias de accesibilidad en Perfil (a11y.preferences)', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await clearSession();
    setOnline(false);
    await saveSession('jwt-1', { id: 1, nombre: 'Luis', email: 'l@cl.cl', plan: 'free' });
  });

  afterEach(() => {
    setOnline(true);
  });

  it('activar alto contraste y escala Muy grande en Perfil actualiza el tema activo y persiste', async () => {
    const screen = await render(
      <PreferencesProvider>
        <ProbeAndProfile />
      </PreferencesProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('active-contrast').props.children).toBe('false');
      expect(screen.getByTestId('active-scale').props.children).toBe('normal');
    });

    await fireEvent(screen.getByTestId('pref-high-contrast'), 'valueChange', true);
    await fireEvent.press(screen.getByTestId('pref-scale-muy-grande'));

    await waitFor(() => {
      expect(screen.getByTestId('active-contrast').props.children).toBe('true');
      expect(screen.getByTestId('active-scale').props.children).toBe('muy_grande');
    });

    const persisted = await loadLocalPreferences();
    expect(persisted.altoContraste).toBe(true);
    expect(persisted.escalaTexto).toBe('muy_grande');
  });
});
