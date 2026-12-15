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
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const AuthTertiaryButton: React.FC<AuthTertiaryButtonProps> = ({
  label,
  onPress,
  variant = 'labelLarge',
  accessibilityLabel,
  style,
  testID,
}) => {
  const theme = useTheme<AppTheme>();
  const { focusHandlers, focusRingStyle } = useFocusRing();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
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
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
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
