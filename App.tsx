import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useKeyboardShortcuts } from './src/a11y/useKeyboardShortcuts';
import { ShortcutsHelpDialog } from './src/components/ShortcutsHelpDialog';
import {
  A11Y_LABELS,
  AUTH_MESSAGES,
  CALENDAR_MESSAGES,
  EVENT_MESSAGES,
  NOTIFICATION_MESSAGES,
  PROFILE_MESSAGES,
} from './src/constants/messages';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { EventsProvider } from './src/context/EventsContext';
import { PreferencesProvider, usePreferences } from './src/context/PreferencesContext';
import { RealtimeProvider } from './src/context/RealtimeContext';
import { isOnline } from './src/services/network';
import {
  attachNotificationListeners,
  fetchNotificationsApi,
} from './src/services/notifications';
import { LoginScreen } from './src/screens/LoginScreen';
import { RegisterScreen } from './src/screens/RegisterScreen';
import { ForgotPasswordScreen } from './src/screens/ForgotPasswordScreen';
import { ResetPasswordScreen } from './src/screens/ResetPasswordScreen';
import { EventListScreen } from './src/screens/EventListScreen';
import { ExploreScreen } from './src/screens/ExploreScreen';
import { EventDetailScreen } from './src/screens/EventDetailScreen';
import { EventFormScreen } from './src/screens/EventFormScreen';
import { NotificationsScreen } from './src/screens/NotificationsScreen';
import { CalendarsScreen } from './src/screens/CalendarsScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import type {
  AppStackParamList,
  AuthStackParamList,
  MainTabsParamList,
} from './src/types/navigation';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const MainTabs = createBottomTabNavigator<MainTabsParamList>();
const AppStack = createNativeStackNavigator<AppStackParamList>();
const navigationRef = createNavigationContainerRef<AppStackParamList>();

function AuthNavigator() {
  return (
    <AuthStack.Navigator>
      <AuthStack.Screen
        name="Login"
        component={LoginScreen}
        options={{ title: AUTH_MESSAGES.loginTitle }}
      />
      <AuthStack.Screen
        name="Register"
        component={RegisterScreen}
        options={{ title: AUTH_MESSAGES.registerTitle }}
      />
      <AuthStack.Screen
        name="ForgotPassword"
        component={ForgotPasswordScreen}
        options={{ title: AUTH_MESSAGES.forgotTitle }}
      />
      <AuthStack.Screen
        name="ResetPassword"
        component={ResetPasswordScreen}
        options={{ title: AUTH_MESSAGES.resetTitle }}
      />
    </AuthStack.Navigator>
  );
}

function MainTabNavigator() {
  const { theme } = usePreferences();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!isOnline()) return;
    fetchNotificationsApi({ page: 1, limit: 1, soloNoLeidas: true })
      .then((data) => setUnreadCount(data.unreadCount))
      .catch(() => {});
  }, []);

  return (
    <MainTabs.Navigator
      screenOptions={{
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.onSurfaceVariant,
        tabBarStyle: {
          backgroundColor: theme.colors.surface,
          borderTopColor: theme.colors.outline,
        },
        headerStyle: {
          backgroundColor: theme.colors.surface,
        },
        headerTintColor: theme.colors.onSurface,
      }}
    >
      <MainTabs.Screen
        name="MisEventos"
        component={EventListScreen}
        options={{
          title: EVENT_MESSAGES.myEventsTitle,
          tabBarLabel: EVENT_MESSAGES.myEventsTitle,
          tabBarAccessibilityLabel: A11Y_LABELS.tabMyEvents,
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons
              name="calendar-check"
              color={color}
              size={size}
              accessible={false}
              importantForAccessibility="no"
            />
          ),
        }}
      />
      <MainTabs.Screen
        name="Explorar"
        component={ExploreScreen}
        options={{
          title: EVENT_MESSAGES.exploreTitle,
          tabBarLabel: 'Explorar',
          tabBarAccessibilityLabel: A11Y_LABELS.tabExplore,
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons
              name="compass-outline"
              color={color}
              size={size}
              accessible={false}
              importantForAccessibility="no"
            />
          ),
        }}
      />
      <MainTabs.Screen
        name="Notificaciones"
        component={NotificationsScreen}
        options={{
          title: NOTIFICATION_MESSAGES.title,
          tabBarLabel: NOTIFICATION_MESSAGES.title,
          tabBarAccessibilityLabel: A11Y_LABELS.tabNotifications,
          tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons
              name="bell-outline"
              color={color}
              size={size}
              accessible={false}
              importantForAccessibility="no"
            />
          ),
        }}
      />
      <MainTabs.Screen
        name="Calendarios"
        component={CalendarsScreen}
        options={{
          title: CALENDAR_MESSAGES.title,
          tabBarLabel: CALENDAR_MESSAGES.title,
          tabBarAccessibilityLabel: A11Y_LABELS.tabCalendars,
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons
              name="calendar-sync"
              color={color}
              size={size}
              accessible={false}
              importantForAccessibility="no"
            />
          ),
        }}
      />
      <MainTabs.Screen
        name="Perfil"
        component={ProfileScreen}
        options={{
          title: PROFILE_MESSAGES.title,
          tabBarLabel: PROFILE_MESSAGES.title,
          tabBarAccessibilityLabel: A11Y_LABELS.tabProfile,
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons
              name="account-circle-outline"
              color={color}
              size={size}
              accessible={false}
              importantForAccessibility="no"
            />
          ),
        }}
      />
    </MainTabs.Navigator>
  );
}

function AuthenticatedNavigator() {
  const { theme } = usePreferences();

  return (
    <AppStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: theme.colors.surface },
        headerTintColor: theme.colors.onSurface,
      }}
    >
      <AppStack.Screen
        name="MainTabs"
        component={MainTabNavigator}
        options={{ headerShown: false }}
      />
      <AppStack.Screen
        name="EventDetail"
        component={EventDetailScreen}
        options={{ title: EVENT_MESSAGES.detailTitle }}
      />
      <AppStack.Screen
        name="EventForm"
        component={EventFormScreen}
        options={{ title: EVENT_MESSAGES.createTitle }}
      />
    </AppStack.Navigator>
  );
}

function RootNavigator() {
  const { user, loading } = useAuth();
  const { theme, preferences } = usePreferences();
  const [shortcutsHelpOpen, setShortcutsHelpOpen] = useState(false);

  const shortcutHandlers = useMemo(
    () => ({
      onNewEvent: () => {
        if (user && navigationRef.isReady()) {
          navigationRef.navigate('EventForm');
        }
      },
      onGoTab: (tab: keyof MainTabsParamList) => {
        if (user && navigationRef.isReady()) {
          navigationRef.navigate('MainTabs', { screen: tab });
        }
      },
      onOpenHelp: () => {
        if (user) setShortcutsHelpOpen(true);
      },
      onEscape: () => {
        setShortcutsHelpOpen(false);
      },
    }),
    [user]
  );

  useKeyboardShortcuts(shortcutHandlers, Boolean(user) && preferences.atajosTeclado);

  useEffect(() => {
    if (!user) return;
    return attachNotificationListeners({
      onTapEvent: (eventId) => {
        if (navigationRef.isReady()) {
          navigationRef.navigate('EventDetail', {
            eventId: `remote-${eventId}`,
            remoteId: eventId,
          });
        }
      },
    });
  }, [user]);

  if (loading) {
    return (
      <View style={[styles.loading, { backgroundColor: theme.colors.background }]}>
        <ActivityIndicator
          size="large"
          color={theme.colors.primary}
          accessibilityLabel="Cargando sesión"
        />
      </View>
    );
  }

  return (
    <>
      <NavigationContainer ref={navigationRef}>
        {user ? <AuthenticatedNavigator /> : <AuthNavigator />}
      </NavigationContainer>
      <ShortcutsHelpDialog
        visible={shortcutsHelpOpen}
        onDismiss={() => setShortcutsHelpOpen(false)}
      />
    </>
  );
}

function ThemedApp() {
  const { theme } = usePreferences();
  return (
    <PaperProvider theme={theme}>
      <StatusBar style="dark" />
      <AuthProvider>
        <EventsProvider>
          <RealtimeProvider>
            <RootNavigator />
          </RealtimeProvider>
        </EventsProvider>
      </AuthProvider>
    </PaperProvider>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <PreferencesProvider>
        <ThemedApp />
      </PreferencesProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
