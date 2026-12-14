import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Linking, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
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
import { NOTIFICATION_MESSAGES } from '../constants/messages';
import { ApiError } from '../services/api';
import { formatDateTimeCL } from '../services/dates';
import { isOnline } from '../services/network';
import {
  fetchNotificationsApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
  NotificationItem,
  sendTestNotificationApi,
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
      ? 'swap-horizontal-circle-outline'
      : item.tipo === 'prueba'
        ? 'bell-check-outline'
        : 'bell-ring-outline';

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.titulo}. ${item.cuerpo}. ${
        item.leida ? 'Leída' : 'Sin leer'
      }`}
      testID={`notif-item-${item.id}`}
      {...focusHandlers}
      style={[
        styles.row,
        {
          backgroundColor: item.leida ? theme.colors.surface : theme.colors.primaryContainer,
          borderColor: theme.colors.outline,
          borderWidth: theme.custom.borderWidth,
          borderRadius: theme.roundness,
        },
        focusRingStyle,
      ]}
    >
      <MaterialCommunityIcons
        name={icon as never}
        size={22}
        color={item.leida ? theme.colors.onSurfaceVariant : theme.colors.onPrimaryContainer}
        style={styles.rowIcon}
        accessible={false}
        importantForAccessibility="no"
      />
      <View style={styles.rowBody}>
        <AppText
          variant="titleSmall"
          style={{
            color: item.leida ? theme.colors.onSurface : theme.colors.onPrimaryContainer,
          }}
        >
          {item.titulo}
        </AppText>
        <AppText
          variant="bodyMedium"
          style={{
            color: item.leida ? theme.colors.onSurfaceVariant : theme.colors.onPrimaryContainer,
          }}
        >
          {item.cuerpo}
        </AppText>
        <AppText variant="labelSmall" style={[styles.dateText, { color: theme.colors.onSurfaceVariant }]}>
          {formatDateTimeCL(item.createdAt)} · {item.leida ? 'Leída' : 'Nueva'}
        </AppText>
      </View>
    </Pressable>
  );
};

export const NotificationsScreen: React.FC = () => {
  const theme = useTheme<AppTheme>();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const headerRef = useFocusOnMount();

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sendingTest, setSendingTest] = useState(false);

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
      setItems(data.items);
    } catch {
      // Conservar lista actual
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handlePressItem = async (item: NotificationItem) => {
    if (!item.leida && isOnline()) {
      try {
        await markNotificationReadApi(item.id);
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
      setItems((prev) => prev.map((n) => ({ ...n, leida: true })));
      setFeedback('Todas las notificaciones fueron marcadas como leídas.');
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
        setItems((prev) => [res.notification!, ...prev]);
      }
      setFeedback(NOTIFICATION_MESSAGES.testSent);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudo enviar la notificación de prueba.'
      );
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.headerBlock}>
        <AppText
          ref={headerRef as never}
          variant="headlineSmall"
          accessibilityRole="header"
          style={[styles.header, { color: theme.colors.onBackground }]}
        >
          {NOTIFICATION_MESSAGES.title}
        </AppText>

        {permissionDenied ? (
          <View
            testID="notif-permission-banner"
            style={[
              styles.permBanner,
              {
                backgroundColor: theme.colors.errorContainer,
                borderColor: theme.colors.error,
                borderWidth: theme.custom.borderWidth,
                borderRadius: theme.roundness,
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

        <View style={styles.actionsRow}>
          <AppButton
            label={NOTIFICATION_MESSAGES.sendTest}
            icon="bell-ring-outline"
            loading={sendingTest}
            onPress={() => {
              void handleSendTest();
            }}
            testID="notif-send-test"
            style={styles.actionBtn}
          />
          <AppButton
            label={NOTIFICATION_MESSAGES.markAllRead}
            mode="outlined"
            onPress={() => {
              void handleMarkAllRead();
            }}
            testID="notif-mark-all-read"
            style={styles.actionBtn}
          />
        </View>
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={items.length === 0 ? styles.emptyContainer : styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void loadData()} />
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
  container: { flex: 1 },
  headerBlock: { paddingHorizontal: 16, paddingTop: 12 },
  header: { marginBottom: 10 },
  permBanner: { padding: 12, marginBottom: 10 },
  settingsBtn: { marginTop: 8, alignSelf: 'flex-start' },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  actionBtn: { flexGrow: 1 },
  listContent: { padding: 16 },
  emptyContainer: { flexGrow: 1, padding: 16 },
  row: {
    minHeight: MIN_TOUCH,
    padding: 12,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  rowIcon: { marginRight: 10, marginTop: 2 },
  rowBody: { flex: 1 },
  dateText: { marginTop: 6 },
});
