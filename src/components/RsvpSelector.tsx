import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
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

const OPTIONS: Array<{ value: AttendanceStatus; label: string }> = [
  { value: 'asistire', label: EVENT_MESSAGES.rsvpLabels.asistire },
  { value: 'quizas', label: EVENT_MESSAGES.rsvpLabels.quizas },
  { value: 'no_asistire', label: EVENT_MESSAGES.rsvpLabels.no_asistire },
];

const RsvpOptionButton: React.FC<{
  optionValue: AttendanceStatus;
  label: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  testID?: string;
}> = ({ optionValue, label, selected, disabled, onPress, testID }) => {
  const theme = useTheme<AppTheme>();
  const { focusHandlers, focusRingStyle } = useFocusRing();
  const isDecline = optionValue === 'no_asistire';
  const unselectedBorder = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;

  const backgroundColor = disabled
    ? theme.colors.surfaceDisabled
    : selected
      ? isDecline
        ? theme.colors.errorContainer
        : theme.colors.secondaryContainer
      : theme.custom.surfaceContainerLow;

  const foregroundColor = disabled
    ? theme.colors.onSurfaceDisabled
    : selected
      ? isDecline
        ? theme.colors.onErrorContainer
        : theme.colors.onSecondaryContainer
      : theme.colors.onSurface;

  const borderColor = selected
    ? isDecline
      ? theme.colors.error
      : theme.colors.primary
    : unselectedBorder;

  const borderWidth = selected
    ? theme.custom.altoContraste
      ? 2
      : 0
    : theme.custom.borderWidth;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityLabel={`Confirmación de asistencia: ${label}`}
      accessibilityState={{ selected, disabled }}
      testID={testID}
      {...focusHandlers}
      style={({ pressed }) => [
        styles.option,
        {
          backgroundColor:
            !selected && pressed && !disabled ? theme.custom.surfaceContainer : backgroundColor,
          borderColor,
          borderWidth,
        },
        focusRingStyle,
      ]}
    >
      <AppText
        variant="labelMedium"
        numberOfLines={1}
        style={[styles.optionLabel, { color: foregroundColor }]}
      >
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
            optionValue={opt.value}
            label={opt.label}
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
    alignItems: 'center',
    gap: 6,
  },
  option: {
    flex: 1,
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionLabel: {
    fontWeight: '600',
    textAlign: 'center',
  },
});
