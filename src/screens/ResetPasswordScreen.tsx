import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { HelperText, TextInput, useTheme } from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { LiveRegion } from '../components/LiveRegion';
import { AUTH_MESSAGES } from '../constants/messages';
import { ApiError } from '../services/api';
import { confirmPasswordReset } from '../services/auth';
import type { AppTheme } from '../theme/theme';
import type { AuthStackParamList } from '../types/navigation';

type Props = NativeStackScreenProps<AuthStackParamList, 'ResetPassword'>;

export const ResetPasswordScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme<AppTheme>();
  const headerRef = useFocusOnMount();

  const [email, setEmail] = useState(route.params?.email ?? '');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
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

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: theme.colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <AppText
            ref={headerRef as never}
            variant="headlineMedium"
            accessibilityRole="header"
            style={[styles.title, { color: theme.colors.onBackground }]}
          >
            {AUTH_MESSAGES.resetTitle}
          </AppText>

          {successMessage ? (
            <LiveRegion message={successMessage} politeness="polite" visible tone="info" />
          ) : null}
          {errorMessage ? (
            <LiveRegion message={errorMessage} politeness="assertive" visible tone="error" />
          ) : null}

          <TextInput
            label={AUTH_MESSAGES.emailLabel}
            accessibilityLabel={AUTH_MESSAGES.emailLabel}
            value={email}
            onChangeText={(text) => {
              setEmail(text);
              if (emailError) setEmailError(null);
            }}
            mode="outlined"
            keyboardType="email-address"
            autoCapitalize="none"
            error={Boolean(emailError)}
            testID="reset-email"
            style={styles.input}
          />
          {emailError ? (
            <HelperText type="error" visible>
              {emailError}
            </HelperText>
          ) : null}

          <TextInput
            label={AUTH_MESSAGES.codeLabel}
            accessibilityLabel={AUTH_MESSAGES.codeLabel}
            value={code}
            onChangeText={(text) => {
              setCode(text);
              if (codeError) setCodeError(null);
            }}
            mode="outlined"
            keyboardType="number-pad"
            maxLength={6}
            error={Boolean(codeError)}
            testID="reset-code"
            style={styles.input}
          />
          {codeError ? (
            <HelperText type="error" visible>
              {codeError}
            </HelperText>
          ) : null}

          <TextInput
            label={AUTH_MESSAGES.newPasswordLabel}
            accessibilityLabel={AUTH_MESSAGES.newPasswordLabel}
            value={newPassword}
            onChangeText={(text) => {
              setNewPassword(text);
              if (passwordError) setPasswordError(null);
            }}
            mode="outlined"
            secureTextEntry
            autoCapitalize="none"
            error={Boolean(passwordError)}
            testID="reset-password"
            style={styles.input}
          />
          {passwordError ? (
            <HelperText type="error" visible>
              {passwordError}
            </HelperText>
          ) : null}

          <AppButton
            label={AUTH_MESSAGES.resetButton}
            onPress={handleSubmit}
            loading={submitting}
            testID="reset-submit"
            style={styles.button}
          />

          <AppButton
            label={AUTH_MESSAGES.goToLogin}
            mode="text"
            onPress={() => navigation.navigate('Login')}
            style={styles.button}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 440, alignSelf: 'center' },
  title: { marginBottom: 16 },
  input: { marginBottom: 8 },
  button: { marginTop: 12 },
});
