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

type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;

export const RegisterScreen: React.FC<Props> = ({ navigation }) => {
  const theme = useTheme<AppTheme>();
  const { register } = useAuth();
  const headerRef = useFocusOnMount();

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
            {AUTH_MESSAGES.registerTitle}
          </AppText>

          {formError ? (
            <LiveRegion message={formError} politeness="assertive" visible tone="error" />
          ) : null}

          <TextInput
            label={AUTH_MESSAGES.nameLabel}
            accessibilityLabel={AUTH_MESSAGES.nameLabel}
            value={nombre}
            onChangeText={(text) => {
              setNombre(text);
              if (nombreError) setNombreError(null);
            }}
            mode="outlined"
            error={Boolean(nombreError)}
            testID="register-name"
            style={styles.input}
          />
          {nombreError ? (
            <HelperText type="error" visible>
              {nombreError}
            </HelperText>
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
            testID="register-email"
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
            error={Boolean(passwordError)}
            testID="register-password"
            style={styles.input}
          />
          {passwordError ? (
            <HelperText type="error" visible>
              {passwordError}
            </HelperText>
          ) : null}

          <AppButton
            label={AUTH_MESSAGES.registerButton}
            onPress={handleSubmit}
            loading={submitting}
            testID="register-submit"
            style={styles.submitButton}
          />

          <AppButton
            label={AUTH_MESSAGES.goToLogin}
            mode="text"
            onPress={() => navigation.goBack()}
            style={styles.linkButton}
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
  submitButton: { marginTop: 12 },
  linkButton: { marginTop: 10 },
});
