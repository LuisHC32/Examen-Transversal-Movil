import React from 'react';
import { Pressable, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { useTheme } from 'react-native-paper';
import { useFocusRing } from '../a11y/useFocusRing';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import { AppText } from './AppText';

export interface AuthTertiaryButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'labelMedium' | 'labelLarge';
  accessibilityRole?: 'button' | 'link';
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const AuthTertiaryButton: React.FC<AuthTertiaryButtonProps> = ({
  label,
  onPress,
  variant = 'labelLarge',
  accessibilityRole = 'button',
  accessibilityLabel,
  style,
  testID,
}) => {
  const theme = useTheme<AppTheme>();
  const { focusHandlers, focusRingStyle } = useFocusRing();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      testID={testID}
      {...focusHandlers}
      style={({ pressed }) => [
        styles.tertiaryButton,
        {
          backgroundColor: pressed
            ? theme.custom?.tertiaryHoverBg ?? theme.colors.secondaryContainer
            : 'transparent',
        },
        focusRingStyle,
        style,
      ]}
    >
      <AppText
        variant={variant}
        style={[
          styles.tertiaryLabel,
          {
            color: theme.colors.primary,
          },
        ]}
      >
        {label}
      </AppText>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  tertiaryButton: {
    minWidth: Math.max(MIN_TOUCH, 48),
    minHeight: Math.max(MIN_TOUCH, 48),
    paddingHorizontal: 10,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tertiaryLabel: {
    fontWeight: '600',
    letterSpacing: 0.1,
  },
});
