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

type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;

export const RegisterScreen: React.FC<Props> = ({ navigation }) => {
  const theme = useTheme<AppTheme>();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const { register } = useAuth();
  const headerRef = useFocusOnMount();
  const emailInputRef = useRef<AuthTextInputRef | null>(null);
  const passwordInputRef = useRef<AuthTextInputRef | null>(null);

  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nombreError, setNombreError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    setFormError(null);
    let valid = true;

    if (!nombre.trim()) {
      setNombreError(AUTH_MESSAGES.nameRequired);
      valid = false;
    } else {
      setNombreError(null);
    }

    if (!email.trim() || !email.includes('@')) {
      setEmailError(AUTH_MESSAGES.emailInvalid);
      valid = false;
    } else {
      setEmailError(null);
    }

    if (password.length < 8) {
      setPasswordError(AUTH_MESSAGES.passwordShort);
      valid = false;
    } else {
      setPasswordError(null);
    }

    if (!valid) {
      setFormError('Corrige los errores del formulario para crear tu cuenta.');
      return;
    }

    setSubmitting(true);
    try {
      await register(nombre.trim(), email.trim(), password);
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
            subtitle={AUTH_MESSAGES.registerSubtitle}
          />

          <View
            accessibilityLabel={AUTH_MESSAGES.registerFormAriaLabel}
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
              label={AUTH_MESSAGES.nameLabel}
              icon="account-outline"
              value={nombre}
              onChangeText={(text) => {
                setNombre(text);
                if (nombreError) setNombreError(null);
              }}
              placeholder={AUTH_MESSAGES.namePlaceholder}
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
              returnKeyType="next"
              onSubmitEditing={() => emailInputRef.current?.focus()}
              error={nombreError}
              testID="register-name"
            />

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
              testID="register-email"
              inputRef={emailInputRef}
            />

            <AuthTextField
              label={AUTH_MESSAGES.passwordLabel}
              icon="lock-outline"
              value={password}
              onChangeText={(text) => {
                setPassword(text);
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
              testID="register-password"
              togglePasswordTestID="register-toggle-password"
              inputRef={passwordInputRef}
            />

            {formError ? (
              <LiveRegion
                message={formError}
                politeness="assertive"
                visible
                tone="error"
                testID="register-error"
              />
            ) : null}

            <AppButton
              label={AUTH_MESSAGES.registerButton}
              onPress={handleSubmit}
              loading={submitting}
              testID="register-submit"
              style={styles.primaryPillButton}
            />
          </View>
        </View>

        <View style={styles.footer}>
          <AppText variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
            {AUTH_MESSAGES.hasAccountPrompt}
          </AppText>
          <AuthTertiaryButton
            label={AUTH_MESSAGES.goToLoginAction}
            variant="labelLarge"
            onPress={() => navigation.navigate('Login')}
            testID="register-go-login"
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
