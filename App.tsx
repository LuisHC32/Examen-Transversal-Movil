import React, { useContext, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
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
import { AppText } from './src/components/AppText';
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
  emitBannerNotification,
  fetchNotificationsApi,
  subscribeBannerNotifications,
  subscribeIncomingNotifications,
  subscribeUnreadCountChanges,
  TopNotificationBannerItem,
} from './src/services/notifications';
import { MIN_TOUCH } from './src/theme/theme';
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
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const [shortcutsHelpOpen, setShortcutsHelpOpen] = useState(false);
  const [topBanner, setTopBanner] = useState<TopNotificationBannerItem | null>(null);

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
    if (!topBanner) return;
    const timer = setTimeout(() => {
      setTopBanner(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [topBanner]);

  useEffect(() => {
    if (!user) {
      setTopBanner(null);
      return;
    }
    const unsubBanner = subscribeBannerNotifications((item) => {
      setTopBanner(item);
    });
    const unsubNative = attachNotificationListeners({
      onReceived: (notification) => {
        const content = notification.request?.content;
        const data = (content?.data ?? {}) as Record<string, unknown>;
        const rawId = data.eventId;
        const eventId =
          typeof rawId === 'number'
            ? rawId
            : typeof rawId === 'string' && /^[1-9]\d*$/.test(rawId)
              ? Number(rawId)
              : null;
        const tipo =
          data.tipo === 'cambio_estado' || data.tipo === 'prueba' ? data.tipo : 'recordatorio';
        emitBannerNotification({
          id: notification.request?.identifier ?? String(Date.now()),
          titulo: content?.title ?? 'Nueva notificación',
          cuerpo: content?.body ?? '',
          tipo,
          eventId,
          dedupeKey: typeof data.dedupeKey === 'string' ? data.dedupeKey : undefined,
        });
      },
      onTapEvent: (eventId) => {
        if (navigationRef.isReady()) {
          navigationRef.navigate('EventDetail', {
            eventId: `remote-${eventId}`,
            remoteId: eventId,
          });
        }
      },
    });
    return () => {
      unsubBanner();
      unsubNative();
    };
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
    <View style={styles.rootContainer}>
      <NavigationContainer ref={navigationRef}>
        {user ? <AuthenticatedNavigator /> : <AuthNavigator />}
      </NavigationContainer>
      {topBanner ? (
        <View
          accessibilityLiveRegion="polite"
          testID="top-notification-banner"
          style={[
            styles.topBannerContainer,
            {
              top: insets.top + 8,
              backgroundColor: theme.colors.inverseSurface,
              borderRadius: theme.custom.altoContraste ? 10 : 18,
              borderColor: theme.custom.altoContraste ? theme.colors.inversePrimary : 'transparent',
              borderWidth: theme.custom.altoContraste ? 2 : 0,
            },
          ]}
        >
          <Pressable
            onPress={() => {
              const target = topBanner;
              setTopBanner(null);
              if (target.eventId && navigationRef.isReady()) {
                navigationRef.navigate('EventDetail', {
                  eventId: `remote-${target.eventId}`,
                  remoteId: target.eventId,
                });
              } else if (navigationRef.isReady()) {
                navigationRef.navigate('MainTabs', { screen: 'Notificaciones' });
              }
            }}
            accessibilityRole="button"
            accessibilityLabel={`${topBanner.titulo}. ${topBanner.cuerpo}`}
            testID="top-notification-banner-body"
            style={styles.topBannerContent}
          >
            <View
              style={[
                styles.topBannerIconBadge,
                { backgroundColor: theme.colors.primary },
              ]}
              accessible={false}
              importantForAccessibility="no-hide-descendants"
            >
              <MaterialCommunityIcons
                name={topBanner.tipo === 'cambio_estado' ? 'swap-horizontal' : 'bell-ring-outline'}
                size={18}
                color={theme.colors.onPrimary}
                accessible={false}
                importantForAccessibility="no"
              />
            </View>
            <View style={styles.topBannerCopy}>
              <AppText
                variant="labelLarge"
                numberOfLines={1}
                style={{ color: theme.colors.inverseOnSurface, fontWeight: '700' }}
              >
                {topBanner.titulo}
              </AppText>
              {topBanner.cuerpo ? (
                <AppText
                  variant="bodySmall"
                  numberOfLines={2}
                  style={{ color: theme.colors.inverseOnSurface }}
                >
                  {topBanner.cuerpo}
                </AppText>
              ) : null}
            </View>
          </Pressable>

          <Pressable
            onPress={() => setTopBanner(null)}
            accessibilityRole="button"
            accessibilityLabel="Cerrar notificación"
            testID="top-notification-banner-close"
            style={styles.topBannerCloseBtn}
          >
            <MaterialCommunityIcons
              name="close"
              size={18}
              color={theme.colors.inverseOnSurface}
              accessible={false}
              importantForAccessibility="no"
            />
          </Pressable>
        </View>
      ) : null}
      <ShortcutsHelpDialog
        visible={shortcutsHelpOpen}
        onDismiss={() => setShortcutsHelpOpen(false)}
      />
    </View>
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
  rootContainer: {
    flex: 1,
  },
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
  topBannerContainer: {
    position: 'absolute',
    left: 16,
    right: 16,
    maxWidth: 520,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 10,
    gap: 8,
    zIndex: 999,
    elevation: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
  },
  topBannerContent: {
    flex: 1,
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  topBannerIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBannerCopy: {
    flex: 1,
    gap: 2,
  },
  topBannerCloseBtn: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
