import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput as RNTextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from 'react-native-paper';
import { useFocusRing } from '../a11y/useFocusRing';
import { AUTH_MESSAGES } from '../constants/messages';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import { AppText } from './AppText';

export type AuthTextInputRef = React.ComponentRef<typeof RNTextInput>;

export interface AuthTextFieldProps {
  label: string;
  icon: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  error?: string | null;
  isPassword?: boolean;
  keyboardType?: TextInputProps['keyboardType'];
  autoCapitalize?: TextInputProps['autoCapitalize'];
  autoComplete?: TextInputProps['autoComplete'];
  textContentType?: TextInputProps['textContentType'];
  returnKeyType?: TextInputProps['returnKeyType'];
  maxLength?: number;
  onSubmitEditing?: () => void;
  testID?: string;
  togglePasswordTestID?: string;
  inputRef?: React.RefObject<AuthTextInputRef | null>;
}

export const AuthTextField: React.FC<AuthTextFieldProps> = ({
  label,
  icon,
  value,
  onChangeText,
  placeholder,
  error,
  isPassword = false,
  keyboardType,
  autoCapitalize = 'sentences',
  autoComplete,
  textContentType,
  returnKeyType,
  maxLength,
  onSubmitEditing,
  testID,
  togglePasswordTestID,
  inputRef,
}) => {
  const theme = useTheme<AppTheme>();
  const [focused, setFocused] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const { focusHandlers: toggleFocusHandlers, focusRingStyle: toggleFocusRingStyle } =
    useFocusRing();

  const hasError = Boolean(error);
  const borderColor = hasError
    ? theme.colors.error
    : focused
      ? theme.colors.primary
      : theme.colors.outline;
  const borderWidth = hasError || focused ? 2 : theme.custom?.borderWidth ?? 1;
  const iconColor = hasError
    ? theme.colors.error
    : focused
      ? theme.colors.primary
      : theme.colors.onSurfaceVariant;
  const inputFontSize = theme.fonts.bodyLarge.fontSize ?? 16;
  const inputLineHeight = theme.fonts.bodyLarge.lineHeight ?? 24;

  const webInputStyle =
    Platform.OS === 'web'
      ? ({
          outlineStyle: 'none',
          outlineWidth: 0,
        } as Record<string, unknown>)
      : undefined;

  const webFocusRing =
    Platform.OS === 'web' && focused
      ? ({
          boxShadow: `0 0 0 1px ${hasError ? theme.colors.error : theme.colors.primary}`,
        } as Record<string, unknown>)
      : undefined;

  return (
    <View style={styles.fieldGroup}>
      <AppText
        variant="labelMedium"
        style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
      >
        {label}
      </AppText>

      <View
        style={[
          styles.inputBox,
          {
            backgroundColor: theme.colors.surface,
            borderColor,
            borderWidth,
            borderRadius: theme.custom?.altoContraste ? 8 : 12,
          },
          webFocusRing,
        ]}
      >
        <MaterialCommunityIcons
          name={icon as never}
          size={20}
          color={iconColor}
          style={styles.leadingIcon}
          accessible={false}
          importantForAccessibility="no"
        />

        <RNTextInput
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={theme.custom?.placeholderColor ?? theme.colors.onSurfaceVariant}
          accessibilityLabel={label}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoComplete={autoComplete}
          textContentType={textContentType}
          returnKeyType={returnKeyType}
          maxLength={maxLength}
          secureTextEntry={isPassword && !passwordVisible}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={onSubmitEditing}
          testID={testID}
          allowFontScaling
          style={[
            styles.input,
            {
              color: theme.colors.onSurface,
              fontSize: inputFontSize,
              lineHeight: inputLineHeight,
              paddingRight: isPassword ? 4 : 16,
            },
            webInputStyle,
          ]}
        />

        {isPassword ? (
          <Pressable
            onPress={() => setPasswordVisible((prev) => !prev)}
            accessibilityRole="button"
            accessibilityLabel={
              passwordVisible ? AUTH_MESSAGES.hidePassword : AUTH_MESSAGES.showPassword
            }
            testID={togglePasswordTestID}
            {...toggleFocusHandlers}
            style={({ pressed }) => [
              styles.toggleButton,
              {
                backgroundColor: pressed
                  ? theme.custom?.surfaceContainer ?? theme.colors.surfaceVariant
                  : 'transparent',
              },
              toggleFocusRingStyle,
            ]}
          >
            <MaterialCommunityIcons
              name={passwordVisible ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={theme.colors.onSurfaceVariant}
              accessible={false}
              importantForAccessibility="no"
            />
          </Pressable>
        ) : null}
      </View>

      {error ? (
        <AppText
          variant="bodySmall"
          accessibilityRole="alert"
          style={[styles.errorCaption, { color: theme.colors.error }]}
        >
          {error}
        </AppText>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  fieldGroup: {
    width: '100%',
    gap: 4,
  },
  fieldLabel: {
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  inputBox: {
    width: '100%',
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
  },
  leadingIcon: {
    marginLeft: 16,
    marginRight: 12,
  },
  input: {
    flex: 1,
    minHeight: 48,
    paddingVertical: 12,
  },
  toggleButton: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  errorCaption: {
    marginTop: 2,
  },
});
