import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from 'react-native-paper';
import { useFocusRing } from '../a11y/useFocusRing';
import { EVENT_MESSAGES } from '../constants/messages';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import type { AttendanceStatus } from '../types/Event';
import { AppText } from './AppText';

export interface RsvpSelectorProps {
  value: AttendanceStatus | null;
  onSelect: (next: AttendanceStatus | null) => void;
  disabled?: boolean;
  testIDPrefix?: string;
}

const OPTIONS: Array<{ value: AttendanceStatus; label: string; icon: string }> = [
  { value: 'asistire', label: EVENT_MESSAGES.rsvpLabels.asistire, icon: 'check-bold' },
  { value: 'quizas', label: EVENT_MESSAGES.rsvpLabels.quizas, icon: 'help-circle-outline' },
  { value: 'no_asistire', label: EVENT_MESSAGES.rsvpLabels.no_asistire, icon: 'close-thick' },
];

const RsvpOptionButton: React.FC<{
  label: string;
  icon: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  testID?: string;
}> = ({ label, icon, selected, disabled, onPress, testID }) => {
  const theme = useTheme<AppTheme>();
  const { focusHandlers, focusRingStyle } = useFocusRing();

  const backgroundColor = selected ? theme.colors.primaryContainer : theme.colors.surface;
  const foregroundColor = disabled
    ? theme.colors.onSurfaceDisabled
    : selected
      ? theme.colors.onPrimaryContainer
      : theme.colors.onSurface;
  const borderColor = selected ? theme.colors.primary : theme.colors.outline;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityLabel={`Confirmación de asistencia: ${label}`}
      accessibilityState={{ selected, disabled }}
      testID={testID}
      {...focusHandlers}
      style={[
        styles.option,
        {
          backgroundColor,
          borderColor,
          borderWidth: selected ? 2 : theme.custom.borderWidth,
          borderRadius: theme.roundness,
        },
        focusRingStyle,
      ]}
    >
      <MaterialCommunityIcons
        name={icon as never}
        size={16}
        color={foregroundColor}
        style={styles.icon}
        accessible={false}
        importantForAccessibility="no"
      />
      <AppText variant="labelMedium" style={{ color: foregroundColor }}>
        {label}
      </AppText>
    </Pressable>
  );
};

export const RsvpSelector: React.FC<RsvpSelectorProps> = ({
  value,
  onSelect,
  disabled = false,
  testIDPrefix = 'rsvp',
}) => {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Selector de confirmación de asistencia"
      style={styles.row}
    >
      {OPTIONS.map((opt) => {
        const selected = value === opt.value;
        return (
          <RsvpOptionButton
            key={opt.value}
            label={opt.label}
            icon={opt.icon}
            selected={selected}
            disabled={disabled}
            testID={`${testIDPrefix}-${opt.value}`}
            onPress={() => onSelect(selected ? null : opt.value)}
          />
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  option: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    marginRight: 6,
  },
});
