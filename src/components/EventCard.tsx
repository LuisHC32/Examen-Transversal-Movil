import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from 'react-native-paper';
import { useFocusRing } from '../a11y/useFocusRing';
import { A11Y_LABELS, EVENT_MESSAGES } from '../constants/messages';
import { formatAccessibleDateTime, formatDateTimeCL } from '../services/dates';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import type { LocalEvent } from '../types/Event';
import { AppText } from './AppText';
import { StatusChip } from './StatusChip';

export interface EventCardProps {
  event: LocalEvent;
  onPress: () => void;
  testID?: string;
}

export function buildEventCardAccessibilityLabel(event: LocalEvent): string {
  const parts: string[] = [
    event.titulo,
    EVENT_MESSAGES.statusLabels[event.estado].toLowerCase(),
    formatAccessibleDateTime(event.startsAt, event.zonaHoraria),
  ];
  if (event.lugar) {
    parts.push(event.lugar);
  }
  if (event.miAsistencia === 'asistire') {
    parts.push('asistirás');
  } else if (event.miAsistencia === 'quizas') {
    parts.push('quizás asistas');
  } else if (event.miAsistencia === 'no_asistire') {
    parts.push('no asistirás');
  }
  parts.push(event.pendingSync ? 'pendiente de sincronizar' : 'sincronizado');
  return parts.join(', ');
}

export const EventCard: React.FC<EventCardProps> = ({ event, onPress, testID }) => {
  const theme = useTheme<AppTheme>();
  const { focusHandlers, focusRingStyle } = useFocusRing();
  const a11yLabel = buildEventCardAccessibilityLabel(event);

  return (
    <Pressable
      onPress={onPress}
      accessible
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityHint={A11Y_LABELS.openEventHint}
      testID={testID ?? `event-card-${event.id}`}
      {...focusHandlers}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.outline,
          borderWidth: theme.custom.borderWidth,
          borderRadius: theme.roundness,
          opacity: pressed ? 0.92 : 1,
        },
        focusRingStyle,
      ]}
    >
      <View style={styles.topRow}>
        <AppText
          variant="titleMedium"
          numberOfLines={2}
          ellipsizeMode="tail"
          style={[styles.title, { color: theme.colors.onSurface }]}
        >
          {event.titulo}
        </AppText>
        <MaterialCommunityIcons
          name={event.pendingSync ? 'cloud-upload-outline' : 'cloud-check-outline'}
          size={20}
          color={event.pendingSync ? theme.colors.error : theme.colors.secondary}
          accessible={false}
          importantForAccessibility="no"
          testID={`sync-icon-${event.id}`}
        />
      </View>

      <View style={styles.metaRow}>
        <MaterialCommunityIcons
          name="clock-outline"
          size={16}
          color={theme.colors.onSurfaceVariant}
          style={styles.metaIcon}
          accessible={false}
          importantForAccessibility="no"
        />
        <AppText variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
          {formatDateTimeCL(event.startsAt, event.zonaHoraria)}
        </AppText>
      </View>

      <View style={styles.metaRow}>
        <MaterialCommunityIcons
          name="map-marker-outline"
          size={16}
          color={theme.colors.onSurfaceVariant}
          style={styles.metaIcon}
          accessible={false}
          importantForAccessibility="no"
        />
        <AppText
          variant="bodySmall"
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[styles.locationText, { color: theme.colors.onSurfaceVariant }]}
        >
          {event.lugar ?? EVENT_MESSAGES.noLocation}
        </AppText>
      </View>

      <View style={styles.footerRow}>
        <StatusChip estado={event.estado} />
        <AppText variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
          {EVENT_MESSAGES.categoryLabels[event.categoria]}
        </AppText>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: {
    minHeight: MIN_TOUCH,
    padding: 14,
    marginBottom: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  title: {
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  metaIcon: {
    marginRight: 6,
  },
  locationText: {
    flex: 1,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 8,
  },
});
