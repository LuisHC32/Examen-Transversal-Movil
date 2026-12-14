import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useTheme } from 'react-native-paper';
import { useFocusRing } from '../a11y/useFocusRing';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import { AppText } from './AppText';

export interface AccessibleChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
}

export const AccessibleChip: React.FC<AccessibleChipProps> = ({
  label,
  selected,
  onPress,
  accessibilityLabel,
  testID,
}) => {
  const theme = useTheme<AppTheme>();
  const { focusHandlers, focusRingStyle } = useFocusRing();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      testID={testID}
      {...focusHandlers}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? theme.colors.primaryContainer : theme.colors.surface,
          borderColor: selected ? theme.colors.primary : theme.colors.outline,
          borderWidth: selected ? 2 : theme.custom.borderWidth,
          borderRadius: 20,
        },
        focusRingStyle,
      ]}
    >
      <AppText
        variant="labelMedium"
        style={{
          color: selected ? theme.colors.onPrimaryContainer : theme.colors.onSurface,
        }}
      >
        {label}
      </AppText>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  chip: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
});
