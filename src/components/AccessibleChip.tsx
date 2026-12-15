import React from 'react';
import { Pressable, StyleProp, StyleSheet, ViewStyle } from 'react-native';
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
  style?: StyleProp<ViewStyle>;
}

export const AccessibleChip: React.FC<AccessibleChipProps> = ({
  label,
  selected,
  onPress,
  accessibilityLabel,
  testID,
  style,
}) => {
  const theme = useTheme<AppTheme>();
  const { focusHandlers, focusRingStyle } = useFocusRing();
  const unselectedBorder = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;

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
          backgroundColor: selected ? theme.colors.secondaryContainer : theme.colors.surface,
          borderColor: selected ? theme.colors.primary : unselectedBorder,
          borderWidth: selected ? 2 : theme.custom.borderWidth,
          borderRadius: 9999,
        },
        focusRingStyle,
        style,
      ]}
    >
      <AppText
        variant="labelMedium"
        style={[
          styles.label,
          {
            color: selected ? theme.colors.onSecondaryContainer : theme.colors.onSurface,
          },
        ]}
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
  label: {
    fontWeight: '600',
  },
});
