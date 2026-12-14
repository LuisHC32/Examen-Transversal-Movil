import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Card, useTheme } from 'react-native-paper';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { AUTH_MESSAGES, PROFILE_MESSAGES } from '../constants/messages';
import { useAuth } from '../context/AuthContext';
import type { AppTheme } from '../theme/theme';

export const ProfileScreen: React.FC = () => {
  const theme = useTheme<AppTheme>();
  const { user, logout } = useAuth();
  const headerRef = useFocusOnMount();

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      contentContainerStyle={styles.content}
    >
      <AppText
        ref={headerRef as never}
        variant="headlineSmall"
        accessibilityRole="header"
        style={[styles.header, { color: theme.colors.onBackground }]}
      >
        {PROFILE_MESSAGES.title}
      </AppText>

      <Card
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.outline,
            borderWidth: theme.custom.borderWidth,
          },
        ]}
      >
        <Card.Content>
          <AppText variant="titleLarge" style={{ color: theme.colors.onSurface }}>
            {user?.nombre ?? 'Usuario'}
          </AppText>
          <AppText variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
            {user?.email ?? ''}
          </AppText>
          <View style={styles.planRow}>
            <AppText variant="labelLarge" style={{ color: theme.colors.primary }}>
              Plan actual: {user?.plan === 'premium' ? 'Premium' : 'Gratuito'}
            </AppText>
          </View>
        </Card.Content>
      </Card>

      <AppButton
        label={AUTH_MESSAGES.logoutButton}
        mode="outlined"
        danger
        onPress={() => {
          void logout();
        }}
        testID="profile-logout"
        style={styles.logoutButton}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16 },
  header: { marginBottom: 16 },
  card: { marginBottom: 16 },
  planRow: { marginTop: 8 },
  logoutButton: { marginTop: 8 },
});
