import React from 'react';
import { StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from 'react-native-paper';
import { A11Y_LABELS, SYNC_MESSAGES } from '../constants/messages';
import type { RealtimeMode } from '../services/realtime';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import { AppButton } from './AppButton';
import { AppText } from './AppText';

export interface SyncBannerProps {
  online: boolean;
  syncing: boolean;
  pendingCount: number;
  blockedCount: number;
  lastSyncedCount: number;
  realtimeMode: RealtimeMode;
  onRetryBlocked?: () => void;
}

export const SyncBanner: React.FC<SyncBannerProps> = ({
  online,
  syncing,
  pendingCount,
  blockedCount,
  lastSyncedCount,
  realtimeMode,
  onRetryBlocked,
}) => {
  const theme = useTheme<AppTheme>();

  let text: string;
  let icon: string;
  let bg: string;
  let fg: string;

  if (!online) {
    text = SYNC_MESSAGES.offline;
    icon = 'cloud-off-outline';
    bg = theme.colors.errorContainer;
    fg = theme.colors.onErrorContainer;
  } else if (blockedCount > 0) {
    text = SYNC_MESSAGES.blockedCount(blockedCount);
    icon = 'alert-circle-outline';
    bg = theme.colors.errorContainer;
    fg = theme.colors.onErrorContainer;
  } else if (syncing) {
    text = SYNC_MESSAGES.syncing;
    icon = 'sync';
    bg = theme.colors.primaryContainer;
    fg = theme.colors.onPrimaryContainer;
  } else if (lastSyncedCount > 0 && pendingCount === 0) {
    text = SYNC_MESSAGES.syncedCount(lastSyncedCount);
    icon = 'cloud-check-outline';
    bg = theme.colors.secondaryContainer;
    fg = theme.colors.onSecondaryContainer;
  } else if (realtimeMode === 'realtime') {
    text = SYNC_MESSAGES.realtimeActive;
    icon = 'lightning-bolt-outline';
    bg = theme.colors.secondaryContainer;
    fg = theme.colors.onSecondaryContainer;
  } else if (realtimeMode === 'polling') {
    text = SYNC_MESSAGES.pollingActive;
    icon = 'refresh';
    bg = theme.colors.surfaceVariant;
    fg = theme.colors.onSurfaceVariant;
  } else {
    text =
      pendingCount > 0
        ? `${pendingCount} cambios pendientes de sincronizar`
        : SYNC_MESSAGES.pollingActive;
    icon = 'cloud-outline';
    bg = theme.colors.surfaceVariant;
    fg = theme.colors.onSurfaceVariant;
  }

  return (
    <View
      testID="sync-banner"
      accessibilityLiveRegion="polite"
      accessibilityState={{ busy: syncing }}
      style={[
        styles.banner,
        {
          backgroundColor: bg,
          borderColor: theme.colors.outline,
          borderWidth: theme.custom.borderWidth,
          borderRadius: theme.roundness,
        },
      ]}
    >
      <View style={styles.left}>
        <MaterialCommunityIcons
          name={icon as never}
          size={18}
          color={fg}
          style={styles.icon}
          accessible={false}
          importantForAccessibility="no"
        />
        <AppText variant="labelMedium" style={[styles.text, { color: fg }]}>
          {text}
        </AppText>
      </View>

      {blockedCount > 0 && onRetryBlocked ? (
        <AppButton
          label={SYNC_MESSAGES.retry}
          accessibilityLabel={A11Y_LABELS.retrySync}
          mode="outlined"
          onPress={onRetryBlocked}
          testID="sync-banner-retry"
          style={styles.retryButton}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  icon: {
    marginRight: 8,
  },
  text: {
    flex: 1,
  },
  retryButton: {
    marginLeft: 4,
  },
});
