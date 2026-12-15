import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import { useTheme } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { useFocusRing } from '../a11y/useFocusRing';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { EmptyState } from '../components/EmptyState';
import { LiveRegion } from '../components/LiveRegion';
import { A11Y_LABELS, EVENT_MESSAGES, NOTIFICATION_MESSAGES } from '../constants/messages';
import { ApiError } from '../services/api';
import { formatDateTimeCL } from '../services/dates';
import { isOnline } from '../services/network';
import {
  emitBannerNotification,
  emitUnreadCount,
  fetchNotificationsApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
  NotificationItem,
  presentLocalNotification,
  sendTestNotificationApi,
  subscribeIncomingNotifications,
} from '../services/notifications';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import type { AppStackParamList } from '../types/navigation';

const NotificationRow: React.FC<{
  item: NotificationItem;
  onPress: () => void;
}> = ({ item, onPress }) => {
  const theme = useTheme<AppTheme>();
  const { focusHandlers, focusRingStyle } = useFocusRing();
  const icon =
    item.tipo === 'cambio_estado'
      ? 'swap-horizontal'
      : item.tipo === 'prueba'
        ? 'bell-outline'
        : 'bell-ring-outline';

  const subtleBorderColor = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;

  const isUnread = !item.leida;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.titulo}. ${item.cuerpo}. ${
        item.leida ? 'Leída' : 'Sin leer'
      }`}
      testID={`notif-item-${item.id}`}
      {...focusHandlers}
      style={({ pressed }) => [
        styles.notificationCard,
        {
          backgroundColor: pressed ? theme.custom.surfaceContainerLow : theme.colors.surface,
          borderColor: subtleBorderColor,
          borderWidth: theme.custom.borderWidth,
          borderRadius: theme.custom.altoContraste ? 12 : 24,
        },
        focusRingStyle,
      ]}
    >
      <View
        style={[
          styles.iconBadge,
          {
            backgroundColor: isUnread
              ? theme.colors.secondaryContainer
              : theme.custom.surfaceContainerHigh,
          },
        ]}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        <MaterialCommunityIcons
          name={icon as never}
          size={20}
          color={
            isUnread ? theme.colors.onSecondaryContainer : theme.colors.onSurfaceVariant
          }
          accessible={false}
          importantForAccessibility="no"
        />
      </View>

      <View style={styles.cardBody}>
        <View style={styles.cardTopLine}>
          <AppText
            variant="titleMedium"
            style={[styles.cardTitle, { color: theme.colors.onSurface }]}
          >
            {item.titulo}
          </AppText>
          <View
            style={[
              styles.statusPill,
              {
                backgroundColor: isUnread
                  ? theme.colors.primaryContainer
                  : theme.custom.surfaceContainerHigh,
              },
            ]}
          >
            <AppText
              variant="labelMedium"
              style={[
                styles.statusPillLabel,
                {
                  color: isUnread
                    ? theme.colors.onPrimaryContainer
                    : theme.colors.onSurfaceVariant,
                },
              ]}
            >
              {isUnread ? 'Nueva' : 'Leída'}
            </AppText>
          </View>
        </View>

        <AppText variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
          {item.cuerpo}
        </AppText>

        <AppText
          variant="bodySmall"
          style={[styles.timestampText, { color: theme.colors.onSurfaceVariant }]}
        >
          {formatDateTimeCL(item.createdAt)} · {isUnread ? 'Nueva' : 'Leída'}
        </AppText>
      </View>
    </Pressable>
  );
};

export const NotificationsScreen: React.FC = () => {
  const theme = useTheme<AppTheme>();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const headerRef = useFocusOnMount();
  const createBtnFocus = useFocusRing();
  const testBtnFocus = useFocusRing();
  const markAllFocus = useFocusRing();

  const [items, setItems] = useState<NotificationItem[]>([]);
  const hasSyncedItemsRef = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [feedbackState, setFeedbackState] = useState<{ id: number; text: string } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sendingTest, setSendingTest] = useState(false);

  const feedback = feedbackState?.text ?? null;

  const showFeedback = (text: string) => {
    setFeedbackState({ id: Date.now(), text });
  };

  useEffect(() => {
    if (!feedbackState) return;
    const timer = setTimeout(() => {
      setFeedbackState(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [feedbackState]);

  const loadData = useCallback(async () => {
    try {
      const perms = await Notifications.getPermissionsAsync();
      setPermissionDenied(perms.status !== 'granted');
    } catch {
      // Ignorar en entornos sin módulo nativo
    }

    if (!isOnline()) return;
    setRefreshing(true);
    try {
      const data = await fetchNotificationsApi({ page: 1, limit: 50 });
      hasSyncedItemsRef.current = true;
      setItems(data.items);
      emitUnreadCount(data.unreadCount);
    } catch {
      // Conservar lista actual
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!hasSyncedItemsRef.current) return;
    emitUnreadCount(items.filter((n) => !n.leida).length);
  }, [items]);

  useEffect(() => {
    const unsubIncoming = subscribeIncomingNotifications((incoming) => {
      hasSyncedItemsRef.current = true;
      setItems((prev) => {
        if (prev.some((n) => n.id === incoming.id)) return prev;
        return [incoming, ...prev];
      });
    });

    const unsubFocus =
      typeof navigation?.addListener === 'function'
        ? navigation.addListener('focus', () => {
            void loadData();
          })
        : undefined;

    return () => {
      unsubIncoming();
      unsubFocus?.();
    };
  }, [navigation, loadData]);

  const handlePressItem = async (item: NotificationItem) => {
    if (!item.leida && isOnline()) {
      try {
        await markNotificationReadApi(item.id);
        hasSyncedItemsRef.current = true;
        setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, leida: true } : n)));
      } catch {
        // Continuar con la navegación
      }
    }
    if (item.eventId) {
      navigation.navigate('EventDetail', {
        eventId: `remote-${item.eventId}`,
        remoteId: item.eventId,
      });
    }
  };

  const handleMarkAllRead = async () => {
    setErrorMessage(null);
    try {
      await markAllNotificationsReadApi();
      hasSyncedItemsRef.current = true;
      setItems((prev) => prev.map((n) => ({ ...n, leida: true })));
      showFeedback('Todas las notificaciones fueron marcadas como leídas.');
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudieron actualizar las notificaciones.'
      );
    }
  };

  const handleSendTest = async () => {
    setErrorMessage(null);
    setSendingTest(true);
    try {
      const res = await sendTestNotificationApi();
      if (res.notification) {
        const created = res.notification;
        hasSyncedItemsRef.current = true;
        setItems((prev) => {
          if (prev.some((n) => n.id === created.id)) return prev;
          return [created, ...prev];
        });
        emitBannerNotification({
          id: String(created.id),
          titulo: created.titulo,
          cuerpo: created.cuerpo,
          tipo: created.tipo,
          eventId: created.eventId,
          dedupeKey: created.dedupeKey,
        });
        void presentLocalNotification(created);
      }
      showFeedback(NOTIFICATION_MESSAGES.testSent);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudo enviar la notificación de prueba.'
      );
    } finally {
      setSendingTest(false);
    }
  };

  const subtleBorderColor = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;

  const listHeader = (
    <View style={styles.actionsSection}>
      {permissionDenied ? (
        <View
          testID="notif-permission-banner"
          style={[
            styles.permBanner,
            {
              backgroundColor: theme.colors.errorContainer,
              borderColor: theme.custom.altoContraste ? theme.colors.error : 'transparent',
              borderWidth: theme.custom.altoContraste ? 2 : 0,
              borderRadius: theme.custom.altoContraste ? 10 : 16,
            },
          ]}
        >
          <AppText variant="bodyMedium" style={{ color: theme.colors.onErrorContainer }}>
            {NOTIFICATION_MESSAGES.permissionDenied}
          </AppText>
          <AppButton
            label={NOTIFICATION_MESSAGES.openSettings}
            mode="outlined"
            onPress={() => {
              void Linking.openSettings();
            }}
            testID="notif-open-settings"
            style={styles.settingsBtn}
          />
        </View>
      ) : null}

      {feedback ? <LiveRegion message={feedback} visible politeness="polite" /> : null}
      {errorMessage ? (
        <LiveRegion message={errorMessage} visible politeness="assertive" tone="error" />
      ) : null}

      {/* Secondary Pill CTA: Enviar notificación de prueba */}
      <Pressable
        onPress={() => {
          void handleSendTest();
        }}
        disabled={sendingTest}
        accessibilityRole="button"
        accessibilityLabel={NOTIFICATION_MESSAGES.sendTest}
        accessibilityState={{ disabled: sendingTest, busy: sendingTest }}
        testID="notif-send-test"
        {...testBtnFocus.focusHandlers}
        style={({ pressed }) => [
          styles.secondaryPillButton,
          {
            backgroundColor: pressed ? theme.custom.surfaceContainerLow : theme.colors.surface,
            borderColor: subtleBorderColor,
            borderWidth: theme.custom.borderWidth,
            opacity: sendingTest ? 0.7 : 1,
          },
          testBtnFocus.focusRingStyle,
        ]}
      >
        {sendingTest ? (
          <ActivityIndicator
            size="small"
            color={theme.colors.primary}
            accessible={false}
            importantForAccessibility="no"
          />
        ) : (
          <MaterialCommunityIcons
            name="bell-ring-outline"
            size={18}
            color={theme.colors.primary}
            accessible={false}
            importantForAccessibility="no"
          />
        )}
        <AppText
          variant="labelLarge"
          style={[styles.secondaryPillText, { color: theme.colors.onSurface }]}
        >
          {NOTIFICATION_MESSAGES.sendTest}
        </AppText>
      </Pressable>

      {/* Section Header Row: Recientes + Marcar todas como leídas */}
      <View style={styles.sectionBar}>
        <AppText
          variant="titleMedium"
          style={[styles.sectionTitle, { color: theme.colors.onSurface }]}
        >
          Recientes
        </AppText>

        <Pressable
          onPress={() => {
            void handleMarkAllRead();
          }}
          accessibilityRole="button"
          accessibilityLabel={NOTIFICATION_MESSAGES.markAllRead}
          testID="notif-mark-all-read"
          {...markAllFocus.focusHandlers}
          style={({ pressed }) => [
            styles.tertiaryPillButton,
            {
              backgroundColor: pressed ? theme.custom.tertiaryHoverBg : 'transparent',
            },
            markAllFocus.focusRingStyle,
          ]}
        >
          <MaterialCommunityIcons
            name="check-all"
            size={18}
            color={theme.colors.primary}
            accessible={false}
            importantForAccessibility="no"
          />
          <AppText
            variant="labelMedium"
            style={[styles.tertiaryPillText, { color: theme.colors.primary }]}
          >
            {NOTIFICATION_MESSAGES.markAllRead}
          </AppText>
        </Pressable>
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Sticky Top App Bar */}
      <View
        style={[
          styles.topAppBarOuter,
          {
            backgroundColor: theme.colors.background,
            borderBottomColor: subtleBorderColor,
            borderBottomWidth: theme.custom.borderWidth,
            paddingTop: 14 + insets.top,
          },
        ]}
      >
        <View style={styles.topAppBarInner}>
          <View style={styles.brandGroup}>
            <View
              style={[
                styles.brandBadge,
                {
                  backgroundColor: theme.colors.primary,
                  borderRadius: theme.custom.altoContraste ? 8 : 12,
                },
              ]}
              accessible={false}
              importantForAccessibility="no-hide-descendants"
            >
              <MaterialCommunityIcons
                name="calendar-check"
                size={20}
                color={theme.colors.onPrimary}
                accessible={false}
                importantForAccessibility="no"
              />
            </View>
            <AppText
              ref={headerRef as never}
              variant="headlineSmall"
              accessibilityRole="header"
              style={[styles.topBarTitle, { color: theme.colors.onSurface }]}
            >
              {NOTIFICATION_MESSAGES.title}
            </AppText>
          </View>

          <Pressable
            onPress={() => navigation.navigate('EventForm')}
            accessibilityRole="button"
            accessibilityLabel={A11Y_LABELS.newEventFab}
            testID="notif-create-event"
            {...createBtnFocus.focusHandlers}
            style={({ pressed }) => [
              styles.createButton,
              {
                backgroundColor: pressed ? theme.custom.primaryPressed : theme.colors.primary,
              },
              createBtnFocus.focusRingStyle,
            ]}
          >
            <MaterialCommunityIcons
              name="plus"
              size={18}
              color={theme.colors.onPrimary}
              accessible={false}
              importantForAccessibility="no"
            />
            <AppText
              variant="labelMedium"
              style={[styles.createButtonLabel, { color: theme.colors.onPrimary }]}
            >
              {EVENT_MESSAGES.createShortButton}
            </AppText>
          </Pressable>
        </View>
      </View>

      {/* Main Scrollable Content */}
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        ListHeaderComponent={listHeader}
        contentContainerStyle={[
          styles.listContent,
          items.length === 0 ? styles.listContentEmpty : undefined,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadData()}
            colors={[theme.colors.primary]}
            tintColor={theme.colors.primary}
          />
        }
        renderItem={({ item }) => (
          <NotificationRow item={item} onPress={() => void handlePressItem(item)} />
        )}
        ListEmptyComponent={
          <EmptyState
            icon="bell-outline"
            title={NOTIFICATION_MESSAGES.emptyTitle}
            description={NOTIFICATION_MESSAGES.emptyBody}
          />
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topAppBarOuter: {
    width: '100%',
    paddingBottom: 14,
  },
  topAppBarInner: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  brandBadge: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    fontWeight: '600',
    letterSpacing: -0.15,
  },
  createButton: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 16,
    borderRadius: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  createButtonLabel: {
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  listContent: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 28,
  },
  listContentEmpty: {
    flexGrow: 1,
  },
  actionsSection: {
    gap: 14,
    marginBottom: 12,
  },
  permBanner: {
    padding: 16,
    gap: 10,
  },
  settingsBtn: {
    alignSelf: 'flex-start',
    borderRadius: 9999,
  },
  secondaryPillButton: {
    width: '100%',
    minHeight: MIN_TOUCH,
    paddingHorizontal: 16,
    borderRadius: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryPillText: {
    fontWeight: '600',
  },
  sectionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  tertiaryPillButton: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 10,
    borderRadius: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  tertiaryPillText: {
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  notificationCard: {
    minHeight: MIN_TOUCH,
    padding: 16,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  cardTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: {
    flex: 1,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 9999,
  },
  statusPillLabel: {
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  timestampText: {
    fontVariant: ['tabular-nums'],
  },
});
