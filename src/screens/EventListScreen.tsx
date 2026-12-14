import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from 'react-native-paper';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { AppText } from '../components/AppText';
import { EmptyState } from '../components/EmptyState';
import { EVENT_MESSAGES } from '../constants/messages';
import type { AppTheme } from '../theme/theme';

export const EventListScreen: React.FC = () => {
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
        {EVENT_MESSAGES.myEventsTitle}
      </AppText>
      <EmptyState
        icon="calendar-blank-outline"
        title={EVENT_MESSAGES.emptyMyEventsTitle}
        description={EVENT_MESSAGES.emptyMyEventsBody}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  header: { marginBottom: 12 },
});
