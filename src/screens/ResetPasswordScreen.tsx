import React, { useContext, useEffect, useRef, useState } from 'react';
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
import { ApiError } from '../services/api';
import { confirmPasswordReset } from '../services/auth';
import type { AppTheme } from '../theme/theme';
import type { AuthStackParamList } from '../types/navigation';

type Props = NativeStackScreenProps<AuthStackParamList, 'ResetPassword'>;

export const ResetPasswordScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme<AppTheme>();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const headerRef = useFocusOnMount();
  const codeInputRef = useRef<AuthTextInputRef | null>(null);
  const passwordInputRef = useRef<AuthTextInputRef | null>(null);

  const [email, setEmail] = useState(route.params?.email ?? '');
  const [infoMessage, setInfoMessage] = useState<string | null>(
    route.params?.infoMessage ?? null
  );
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (route.params?.email !== undefined) {
      setEmail(route.params.email);
    }
    if (route.params?.infoMessage !== undefined) {
      setInfoMessage(route.params.infoMessage);
    }
  }, [route.params?.email, route.params?.infoMessage]);

  const handleSubmit = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setInfoMessage(null);
    let valid = true;

    if (!email.trim() || !email.includes('@')) {
      setEmailError(AUTH_MESSAGES.emailInvalid);
      valid = false;
    } else {
      setEmailError(null);
    }

    if (!/^\d{6}$/.test(code.trim())) {
      setCodeError(AUTH_MESSAGES.codeInvalid);
      valid = false;
    } else {
      setCodeError(null);
    }

    if (newPassword.length < 8) {
      setPasswordError(AUTH_MESSAGES.passwordShort);
      valid = false;
    } else {
      setPasswordError(null);
    }

    if (!valid) {
      setErrorMessage('Revisa los campos del formulario antes de continuar.');
      return;
    }

    setSubmitting(true);
    try {
      await confirmPasswordReset(email.trim(), code.trim(), newPassword);
      setSuccessMessage(AUTH_MESSAGES.resetSuccess);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudo actualizar la contraseña.'
      );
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
                {AUTH_MESSAGES.resetTitle}
              </AppText>
            }
            subtitle="Ingresa el código recibido y define tu nueva contraseña."
            icon="shield-key-outline"
          />

          <View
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
            {infoMessage ? (
              <LiveRegion
                message={infoMessage}
                politeness="polite"
                visible
                tone="info"
                testID="reset-info"
              />
            ) : null}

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
              onSubmitEditing={() => codeInputRef.current?.focus()}
              error={emailError}
              testID="reset-email"
            />

            <AuthTextField
              label={AUTH_MESSAGES.codeLabel}
              icon="key-outline"
              value={code}
              onChangeText={(text) => {
                setCode(text);
                if (codeError) setCodeError(null);
              }}
              placeholder={AUTH_MESSAGES.codePlaceholder}
              keyboardType="number-pad"
              maxLength={6}
              returnKeyType="next"
              onSubmitEditing={() => passwordInputRef.current?.focus()}
              error={codeError}
              testID="reset-code"
              inputRef={codeInputRef}
            />

            <AuthTextField
              label={AUTH_MESSAGES.newPasswordLabel}
              icon="lock-outline"
              value={newPassword}
              onChangeText={(text) => {
                setNewPassword(text);
                if (passwordError) setPasswordError(null);
              }}
              placeholder={AUTH_MESSAGES.registerPasswordPlaceholder}
              isPassword
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
              error={passwordError}
              testID="reset-password"
              togglePasswordTestID="reset-toggle-password"
              inputRef={passwordInputRef}
            />

            {successMessage ? (
              <LiveRegion message={successMessage} politeness="polite" visible tone="info" />
            ) : null}
            {errorMessage ? (
              <LiveRegion message={errorMessage} politeness="assertive" visible tone="error" />
            ) : null}

            <AppButton
              label={AUTH_MESSAGES.resetButton}
              onPress={handleSubmit}
              loading={submitting}
              testID="reset-submit"
              style={styles.primaryPillButton}
            />
          </View>
        </View>

        <View style={styles.footer}>
          <AuthTertiaryButton
            label={AUTH_MESSAGES.backToLogin}
            variant="labelLarge"
            accessibilityRole="link"
            onPress={() => navigation.navigate('Login')}
            testID="reset-go-login"
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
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
