import React from 'react';
import { StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from 'react-native-paper';
import { EVENT_MESSAGES } from '../constants/messages';
import type { AppTheme } from '../theme/theme';
import type { EventStatus } from '../types/Event';
import { AppText } from './AppText';

export interface StatusChipProps {
  estado: EventStatus;
  testID?: string;
}

export const StatusChip: React.FC<StatusChipProps> = ({ estado, testID }) => {
  const theme = useTheme<AppTheme>();
  const visual = theme.custom.statusColors[estado];
  const label = EVENT_MESSAGES.statusLabels[estado];
  const showBorder =
    theme.custom.altoContraste || estado === 'en_curso' || estado === 'suspendido';

  return (
    <View
      testID={testID}
      style={[
        styles.chip,
        {
          backgroundColor: visual.background,
          borderColor: showBorder ? visual.border : 'transparent',
          borderWidth: showBorder ? theme.custom.borderWidth : 0,
        },
      ]}
    >
      <MaterialCommunityIcons
        name={visual.icon as never}
        size={14}
        color={visual.foreground}
        style={styles.icon}
        accessible={false}
        importantForAccessibility="no"
      />
      <AppText variant="labelMedium" style={[styles.label, { color: visual.foreground }]}>
        {label}
      </AppText>
    </View>
  );
};

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
  },
  icon: {
    marginRight: 4,
  },
  label: {
    fontWeight: '600',
    letterSpacing: 0.2,
  },
});
