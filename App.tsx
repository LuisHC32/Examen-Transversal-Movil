import React, { useContext, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { PaperProvider } from 'react-native-paper';
import { SafeAreaInsetsContext, SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { useKeyboardShortcuts } from './src/a11y/useKeyboardShortcuts';

try {
  WebBrowser.maybeCompleteAuthSession();
} catch {
  // Ignorar si la ventana no tiene opener (p. ej. encabezado COOP del proveedor)
}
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
  subscribeIncomingNotifications,
  subscribeUnreadCountChanges,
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
import { CalendarSettingsScreen } from './src/screens/CalendarSettingsScreen';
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
  const { theme } = usePreferences();

  return (
    <AuthStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: theme.colors.surface },
        headerTintColor: theme.colors.onSurface,
      }}
    >
      <AuthStack.Screen
        name="Login"
        component={LoginScreen}
        options={{ title: AUTH_MESSAGES.loginTitle, headerShown: false }}
      />
      <AuthStack.Screen
        name="Register"
        component={RegisterScreen}
        options={{ title: AUTH_MESSAGES.registerTitle, headerShown: false }}
      />
      <AuthStack.Screen
        name="ForgotPassword"
        component={ForgotPasswordScreen}
        options={{ title: AUTH_MESSAGES.forgotTitle, headerShown: false }}
      />
      <AuthStack.Screen
        name="ResetPassword"
        component={ResetPasswordScreen}
        options={{ title: AUTH_MESSAGES.resetTitle, headerShown: false }}
      />
    </AuthStack.Navigator>
  );
}

function renderM3TabIcon(
  focused: boolean,
  activeIcon: string,
  inactiveIcon: string,
  bgColor: string,
  activeFg: string,
  inactiveFg: string
) {
  return (
    <View style={[styles.tabIconPill, focused && { backgroundColor: bgColor }]}>
      <MaterialCommunityIcons
        name={(focused ? activeIcon : inactiveIcon) as never}
        color={focused ? activeFg : inactiveFg}
        size={22}
        accessible={false}
        importantForAccessibility="no"
      />
    </View>
  );
}

function MainTabNavigator() {
  const { theme } = usePreferences();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (isOnline()) {
      fetchNotificationsApi({ page: 1, limit: 1, soloNoLeidas: true })
        .then((data) => setUnreadCount(data.unreadCount))
        .catch(() => {});
    }

    const unsubUnread = subscribeUnreadCountChanges((count) => {
      setUnreadCount(count);
    });
    const unsubIncoming = subscribeIncomingNotifications((item) => {
      if (!item.leida) {
        setUnreadCount((prev) => prev + 1);
      }
    });

    return () => {
      unsubUnread();
      unsubIncoming();
    };
  }, []);

  const tabBorderColor = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;

  return (
    <MainTabs.Navigator
      screenOptions={{
        tabBarLabelPosition: 'below-icon',
        tabBarActiveTintColor: theme.colors.onSurface,
        tabBarInactiveTintColor: theme.colors.onSurfaceVariant,
        tabBarStyle: {
          backgroundColor: theme.custom.surfaceContainerLow,
          borderTopColor: tabBorderColor,
          borderTopWidth: theme.custom.borderWidth,
          height: 76 + insets.bottom,
          paddingTop: 8,
          paddingBottom: Math.max(10, insets.bottom),
        },
        tabBarIconStyle: {
          width: 52,
          height: 30,
        },
        tabBarLabelStyle: {
          fontSize: 10.5,
          fontWeight: '600',
          marginTop: 2,
          lineHeight: 14,
        },
        headerStyle: {
          backgroundColor: theme.colors.background,
        },
        headerTintColor: theme.colors.onSurface,
      }}
    >
      <MainTabs.Screen
        name="MisEventos"
        component={EventListScreen}
        options={{
          title: EVENT_MESSAGES.myEventsTitle,
          headerShown: false,
          tabBarLabel: EVENT_MESSAGES.myEventsTitle,
          tabBarAccessibilityLabel: A11Y_LABELS.tabMyEvents,
          tabBarIcon: ({ focused }) =>
            renderM3TabIcon(
              focused,
              'calendar-check',
              'calendar-check-outline',
              theme.colors.secondaryContainer,
              theme.colors.onSecondaryContainer,
              theme.colors.onSurfaceVariant
            ),
        }}
      />
      <MainTabs.Screen
        name="Explorar"
        component={ExploreScreen}
        options={{
          title: EVENT_MESSAGES.exploreTitle,
          headerShown: false,
          tabBarLabel: 'Explorar',
          tabBarAccessibilityLabel: A11Y_LABELS.tabExplore,
          tabBarIcon: ({ focused }) =>
            renderM3TabIcon(
              focused,
              'compass',
              'compass-outline',
              theme.colors.secondaryContainer,
              theme.colors.onSecondaryContainer,
              theme.colors.onSurfaceVariant
            ),
        }}
      />
      <MainTabs.Screen
        name="Notificaciones"
        component={NotificationsScreen}
        options={{
          title: NOTIFICATION_MESSAGES.title,
          headerShown: false,
          tabBarLabel: NOTIFICATION_MESSAGES.title,
          tabBarAccessibilityLabel: A11Y_LABELS.tabNotifications,
          tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
          tabBarIcon: ({ focused }) =>
            renderM3TabIcon(
              focused,
              'bell',
              'bell-outline',
              theme.colors.secondaryContainer,
              theme.colors.onSecondaryContainer,
              theme.colors.onSurfaceVariant
            ),
        }}
      />
      <MainTabs.Screen
        name="Calendarios"
        component={CalendarsScreen}
        options={{
          title: CALENDAR_MESSAGES.title,
          headerShown: false,
          tabBarLabel: 'Calendario',
          tabBarAccessibilityLabel: A11Y_LABELS.tabCalendars,
          tabBarIcon: ({ focused }) =>
            renderM3TabIcon(
              focused,
              'calendar-month',
              'calendar-month-outline',
              theme.colors.secondaryContainer,
              theme.colors.onSecondaryContainer,
              theme.colors.onSurfaceVariant
            ),
        }}
      />
      <MainTabs.Screen
        name="Perfil"
        component={ProfileScreen}
        options={{
          title: PROFILE_MESSAGES.title,
          headerShown: false,
          tabBarLabel: PROFILE_MESSAGES.title,
          tabBarAccessibilityLabel: A11Y_LABELS.tabProfile,
          tabBarIcon: ({ focused }) =>
            renderM3TabIcon(
              focused,
              'account',
              'account-outline',
              theme.colors.secondaryContainer,
              theme.colors.onSecondaryContainer,
              theme.colors.onSurfaceVariant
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
        options={{ title: EVENT_MESSAGES.detailTitle, headerShown: false }}
      />
      <AppStack.Screen
        name="EventForm"
        component={EventFormScreen}
        options={{ title: EVENT_MESSAGES.createTitle, headerShown: false }}
      />
      <AppStack.Screen
        name="CalendarSettings"
        component={CalendarSettingsScreen}
        options={{ title: 'Sincronización y exportación', headerShown: false }}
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
  tabIconPill: {
    width: 52,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
