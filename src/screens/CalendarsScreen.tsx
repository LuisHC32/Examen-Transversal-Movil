import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from 'react-native-paper';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { AppText } from '../components/AppText';
import { EmptyState } from '../components/EmptyState';
import { CALENDAR_MESSAGES } from '../constants/messages';
import type { AppTheme } from '../theme/theme';

export const CalendarsScreen: React.FC = () => {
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
        {CALENDAR_MESSAGES.title}
      </AppText>
      <EmptyState
        icon="calendar-sync"
        title="Sin calendarios conectados"
        description="Aquí podrás conectar Google Calendar, Outlook Calendar o importar archivos .ics."
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  header: { marginBottom: 12 },
});
