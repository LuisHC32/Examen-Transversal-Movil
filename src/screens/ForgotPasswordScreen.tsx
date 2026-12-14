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
import { requestPasswordReset } from '../services/auth';
import type { AppTheme } from '../theme/theme';
import type { AuthStackParamList } from '../types/navigation';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;

export const ForgotPasswordScreen: React.FC<Props> = ({ navigation }) => {
  const theme = useTheme<AppTheme>();
  const headerRef = useFocusOnMount();

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setEmailError(AUTH_MESSAGES.emailInvalid);
      return;
    }
    setEmailError(null);
    setSubmitting(true);
    try {
      const res = await requestPasswordReset(trimmed);
      setInfoMessage(res.message || AUTH_MESSAGES.forgotSent);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudo procesar la solicitud.'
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
            {AUTH_MESSAGES.forgotTitle}
          </AppText>
          <AppText
            variant="bodyMedium"
            style={[styles.subtitle, { color: theme.colors.onSurfaceVariant }]}
          >
            Ingresa tu correo electrónico y te enviaremos un código de 6 dígitos válido por 15 minutos.
          </AppText>

          {infoMessage ? (
            <LiveRegion message={infoMessage} politeness="polite" visible tone="info" />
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
            testID="forgot-email"
            style={styles.input}
          />
          {emailError ? (
            <HelperText type="error" visible>
              {emailError}
            </HelperText>
          ) : null}

          <AppButton
            label={AUTH_MESSAGES.forgotButton}
            onPress={handleSubmit}
            loading={submitting}
            testID="forgot-submit"
            style={styles.button}
          />

          <AppButton
            label={AUTH_MESSAGES.goToReset}
            mode="outlined"
            onPress={() => navigation.navigate('ResetPassword', { email: email.trim() || undefined })}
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
  title: { marginBottom: 8 },
  subtitle: { marginBottom: 16 },
  input: { marginBottom: 8 },
  button: { marginTop: 12 },
});
