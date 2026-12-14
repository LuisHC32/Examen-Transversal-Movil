import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { HelperText, TextInput, useTheme } from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { LiveRegion } from '../components/LiveRegion';
import { AUTH_MESSAGES } from '../constants/messages';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../services/api';
import type { AppTheme } from '../theme/theme';
import type { AuthStackParamList } from '../types/navigation';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export const LoginScreen: React.FC<Props> = ({ navigation }) => {
  const theme = useTheme<AppTheme>();
  const { login, sessionMessage, clearSessionMessage } = useAuth();
  const headerRef = useFocusOnMount();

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
      setPasswordError('Ingresa tu contraseña.');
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

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: theme.colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.card}>
          <AppText
            ref={headerRef as never}
            variant="headlineMedium"
            accessibilityRole="header"
            style={[styles.title, { color: theme.colors.onBackground }]}
          >
            {AUTH_MESSAGES.loginTitle}
          </AppText>
          <AppText
            variant="bodyMedium"
            style={[styles.subtitle, { color: theme.colors.onSurfaceVariant }]}
          >
            {AUTH_MESSAGES.loginSubtitle}
          </AppText>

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
            autoComplete="email"
            textContentType="emailAddress"
            error={Boolean(emailError)}
            testID="login-email"
            style={styles.input}
          />
          {emailError ? (
            <HelperText type="error" visible>
              {emailError}
            </HelperText>
          ) : null}

          <TextInput
            label={AUTH_MESSAGES.passwordLabel}
            accessibilityLabel={AUTH_MESSAGES.passwordLabel}
            value={password}
            onChangeText={(text) => {
              setPassword(text);
              if (passwordError) setPasswordError(null);
            }}
            mode="outlined"
            secureTextEntry
            autoCapitalize="none"
            autoComplete="password"
            textContentType="password"
            error={Boolean(passwordError)}
            testID="login-password"
            style={styles.input}
          />
          {passwordError ? (
            <HelperText type="error" visible>
              {passwordError}
            </HelperText>
          ) : null}

          <AppButton
            label={AUTH_MESSAGES.loginButton}
            onPress={handleSubmit}
            loading={submitting}
            testID="login-submit"
            style={styles.submitButton}
          />

          <AppButton
            label={AUTH_MESSAGES.goToForgot}
            mode="text"
            onPress={() => navigation.navigate('ForgotPassword')}
            style={styles.linkButton}
          />

          <AppButton
            label={AUTH_MESSAGES.goToRegister}
            mode="outlined"
            onPress={() => navigation.navigate('Register')}
            style={styles.linkButton}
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
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  title: {
    marginBottom: 8,
  },
  subtitle: {
    marginBottom: 20,
  },
  input: {
    marginBottom: 8,
  },
  submitButton: {
    marginTop: 12,
  },
  linkButton: {
    marginTop: 10,
  },
});
