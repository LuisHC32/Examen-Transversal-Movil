import React from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from 'react-native-paper';
import { useFocusRing } from '../a11y/useFocusRing';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import { AppText } from './AppText';

export interface AppButtonProps {
  label: string;
  onPress: () => void;
  mode?: 'contained' | 'outlined' | 'text';
  disabled?: boolean;
  loading?: boolean;
  icon?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  danger?: boolean;
}

export const AppButton: React.FC<AppButtonProps> = ({
  label,
  onPress,
  mode = 'contained',
  disabled = false,
  loading = false,
  icon,
  accessibilityLabel,
  accessibilityHint,
  style,
  testID,
  danger = false,
}) => {
  const theme = useTheme<AppTheme>();
  const { focusHandlers, focusRingStyle } = useFocusRing();
  const isDisabled = disabled || loading;

  const baseBg = danger ? theme.colors.error : theme.colors.primary;
  const baseFg = danger ? theme.colors.onError : theme.colors.onPrimary;
  const outlineFg = danger ? theme.colors.error : theme.colors.primary;

  const backgroundColor =
    mode === 'contained'
      ? isDisabled
        ? theme.colors.surfaceDisabled
        : baseBg
      : 'transparent';

  const textColor =
    mode === 'contained'
      ? isDisabled
        ? theme.colors.onSurfaceDisabled
        : baseFg
      : isDisabled
        ? theme.colors.onSurfaceDisabled
        : outlineFg;

  const borderColor =
    mode === 'outlined'
      ? isDisabled
        ? theme.colors.outlineVariant
        : danger
          ? theme.colors.error
          : theme.colors.outline
      : 'transparent';

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      testID={testID}
      {...focusHandlers}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor:
            pressed && !isDisabled && mode === 'contained' && !danger
              ? theme.custom?.primaryPressed ?? backgroundColor
              : backgroundColor,
          borderColor,
          borderWidth: mode === 'outlined' ? theme.custom?.borderWidth ?? 1 : 0,
          borderRadius: theme.roundness,
          opacity: pressed && !isDisabled ? 0.9 : 1,
        },
        focusRingStyle,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={textColor}
          style={styles.icon}
          accessible={false}
          importantForAccessibility="no"
        />
      ) : icon ? (
        <MaterialCommunityIcons
          name={icon as never}
          size={18}
          color={textColor}
          style={styles.icon}
          accessible={false}
          importantForAccessibility="no"
        />
      ) : null}
      <AppText variant="labelLarge" style={[styles.label, { color: textColor }]}>
        {label}
      </AppText>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  button: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    marginRight: 8,
  },
  label: {
    textAlign: 'center',
    flexShrink: 1,
  },
});
