import React, { useContext, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useTheme } from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { AuthBrandHeader, authHeaderTitleStyle } from '../components/AuthBrandHeader';
import { AuthTertiaryButton } from '../components/AuthTertiaryButton';
import { AuthTextField, type AuthTextInputRef } from '../components/AuthTextField';
import { LiveRegion } from '../components/LiveRegion';
import { AUTH_MESSAGES } from '../constants/messages';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../services/api';
import type { AppTheme } from '../theme/theme';
import type { AuthStackParamList } from '../types/navigation';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export const LoginScreen: React.FC<Props> = ({ navigation }) => {
  const theme = useTheme<AppTheme>();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const { login, sessionMessage, clearSessionMessage } = useAuth();
  const headerRef = useFocusOnMount();
  const passwordInputRef = useRef<AuthTextInputRef | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    clearSessionMessage();
    setFormError(null);
    const trimmedEmail = email.trim();
    let valid = true;

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setEmailError(AUTH_MESSAGES.emailInvalid);
      valid = false;
    } else {
      setEmailError(null);
    }

    if (!password) {
      setPasswordError(AUTH_MESSAGES.passwordRequired);
      valid = false;
    } else {
      setPasswordError(null);
    }

    if (!valid) {
      setFormError('Revisa los campos marcados antes de continuar.');
      return;
    }

    setSubmitting(true);
    try {
      await login(trimmedEmail, password);
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
      } else {
        setFormError('No se pudo conectar con el servidor. Inténtalo nuevamente.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const cardBorderColor = theme.custom?.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: theme.colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.container,
          {
            paddingTop: 32 + insets.top,
            paddingBottom: 32 + insets.bottom,
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.mainContent}>
          <AuthBrandHeader
            title={
              <AppText
                ref={headerRef as never}
                variant="headlineMedium"
                accessibilityRole="header"
                style={[authHeaderTitleStyle, { color: theme.colors.onSurface }]}
              >
                {AUTH_MESSAGES.brandName}
              </AppText>
            }
            subtitle={AUTH_MESSAGES.loginSubtitle}
          />

          <View
            accessibilityLabel={AUTH_MESSAGES.loginFormAriaLabel}
            style={[
              styles.authCard,
              {
                backgroundColor: theme.colors.surface,
                borderColor: cardBorderColor,
                borderWidth: theme.custom?.borderWidth ?? 1,
                borderRadius: theme.custom?.altoContraste ? 12 : 24,
              },
            ]}
          >
            <AuthTextField
              label={AUTH_MESSAGES.emailLabel}
              icon="email-outline"
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                if (emailError) setEmailError(null);
              }}
              placeholder={AUTH_MESSAGES.emailPlaceholder}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="next"
              onSubmitEditing={() => passwordInputRef.current?.focus()}
              error={emailError}
              testID="login-email"
            />

            <AuthTextField
              label={AUTH_MESSAGES.passwordLabel}
              icon="lock-outline"
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                if (passwordError) setPasswordError(null);
              }}
              placeholder={AUTH_MESSAGES.passwordPlaceholder}
              isPassword
              autoCapitalize="none"
              autoComplete="password"
              textContentType="password"
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
              error={passwordError}
              testID="login-password"
              togglePasswordTestID="login-toggle-password"
              inputRef={passwordInputRef}
            />

            <View style={styles.forgotWrapper}>
              <AuthTertiaryButton
                label={AUTH_MESSAGES.goToForgot}
                variant="labelMedium"
                onPress={() => navigation.navigate('ForgotPassword')}
                testID="login-forgot"
              />
            </View>

            {sessionMessage ? (
              <LiveRegion message={sessionMessage} politeness="assertive" visible tone="error" />
            ) : null}

            {formError ? (
              <LiveRegion
                message={formError}
                politeness="assertive"
                visible
                tone="error"
                testID="login-error"
              />
            ) : null}

            <AppButton
              label={AUTH_MESSAGES.loginButton}
              onPress={handleSubmit}
              loading={submitting}
              testID="login-submit"
              style={styles.primaryPillButton}
            />
          </View>
        </View>

        <View style={styles.footer}>
          <AppText variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
            {AUTH_MESSAGES.noAccountPrompt}
          </AppText>
          <AuthTertiaryButton
            label={AUTH_MESSAGES.goToRegisterAction}
            variant="labelLarge"
            onPress={() => navigation.navigate('Register')}
            testID="login-go-register"
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 448,
    alignSelf: 'center',
    paddingHorizontal: 24,
    justifyContent: 'space-between',
    gap: 32,
  },
  mainContent: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: 24,
  },
  authCard: {
    width: '100%',
    padding: 24,
    gap: 16,
  },
  forgotWrapper: {
    alignItems: 'flex-end',
    marginTop: -4,
  },
  primaryPillButton: {
    width: '100%',
    minHeight: 48,
    borderRadius: 9999,
    paddingHorizontal: 24,
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
});
