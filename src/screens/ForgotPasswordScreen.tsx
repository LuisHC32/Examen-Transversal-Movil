import React, { useContext, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useTheme } from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { AuthBrandHeader, authHeaderTitleStyle } from '../components/AuthBrandHeader';
import { AuthTextField } from '../components/AuthTextField';
import { LiveRegion } from '../components/LiveRegion';
import { AUTH_MESSAGES } from '../constants/messages';
import { ApiError } from '../services/api';
import { requestPasswordReset } from '../services/auth';
import type { AppTheme } from '../theme/theme';
import type { AuthStackParamList } from '../types/navigation';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;

export const ForgotPasswordScreen: React.FC<Props> = ({ navigation }) => {
  const theme = useTheme<AppTheme>();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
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
          { paddingBottom: 32 + insets.bottom },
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
                {AUTH_MESSAGES.forgotTitle}
              </AppText>
            }
            subtitle="Ingresa tu correo electrónico y te enviaremos un código de 6 dígitos válido por 15 minutos."
            icon="lock-reset"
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
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
              error={emailError}
              testID="forgot-email"
            />

            {infoMessage ? (
              <LiveRegion message={infoMessage} politeness="polite" visible tone="info" />
            ) : null}
            {errorMessage ? (
              <LiveRegion message={errorMessage} politeness="assertive" visible tone="error" />
            ) : null}

            <AppButton
              label={AUTH_MESSAGES.forgotButton}
              onPress={handleSubmit}
              loading={submitting}
              testID="forgot-submit"
              style={styles.primaryPillButton}
            />

            <AppButton
              label={AUTH_MESSAGES.goToReset}
              mode="outlined"
              onPress={() =>
                navigation.navigate('ResetPassword', { email: email.trim() || undefined })
              }
              style={styles.secondaryPillButton}
            />
          </View>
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
    paddingTop: 24,
    justifyContent: 'center',
  },
  mainContent: {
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
  secondaryPillButton: {
    width: '100%',
    minHeight: 48,
    borderRadius: 9999,
    paddingHorizontal: 24,
  },
});
