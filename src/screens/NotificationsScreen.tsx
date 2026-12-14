import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from 'react-native-paper';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { AppText } from '../components/AppText';
import { EmptyState } from '../components/EmptyState';
import { NOTIFICATION_MESSAGES } from '../constants/messages';
import type { AppTheme } from '../theme/theme';

export const NotificationsScreen: React.FC = () => {
  const theme = useTheme<AppTheme>();
  const headerRef = useFocusOnMount();

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <AppText
        ref={headerRef as never}
        variant="headlineSmall"
        accessibilityRole="header"
        style={[styles.header, { color: theme.colors.onBackground }]}
      >
        {NOTIFICATION_MESSAGES.title}
      </AppText>
      <EmptyState
        icon="bell-outline"
        title={NOTIFICATION_MESSAGES.emptyTitle}
        description={NOTIFICATION_MESSAGES.emptyBody}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  header: { marginBottom: 12 },
});
