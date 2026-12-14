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

  return (
    <View
      testID={testID}
      style={[
        styles.chip,
        {
          backgroundColor: visual.background,
          borderColor: visual.border,
          borderWidth: theme.custom.borderWidth,
        },
      ]}
    >
      <MaterialCommunityIcons
        name={visual.icon as never}
        size={15}
        color={visual.foreground}
        style={styles.icon}
        accessible={false}
        importantForAccessibility="no"
      />
      <AppText variant="labelMedium" style={{ color: visual.foreground }}>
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
    borderRadius: 16,
  },
  icon: {
    marginRight: 5,
  },
});
