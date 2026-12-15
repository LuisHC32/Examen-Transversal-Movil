import React from 'react';
import { StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from 'react-native-paper';
import type { AppTheme } from '../theme/theme';
import { AppText } from './AppText';

export interface AuthBrandHeaderProps {
  title: React.ReactNode;
  subtitle: string;
  icon?: string;
}

export const AuthBrandHeader: React.FC<AuthBrandHeaderProps> = ({
  title,
  subtitle,
  icon = 'calendar-check',
}) => {
  const theme = useTheme<AppTheme>();

  return (
    <View style={styles.brandHeader}>
      <View
        style={[
          styles.brandBadge,
          {
            backgroundColor: theme.colors.primary,
            borderRadius: theme.custom?.altoContraste ? 8 : 12,
          },
        ]}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        <MaterialCommunityIcons
          name={icon as never}
          size={26}
          color={theme.colors.onPrimary}
          accessible={false}
          importantForAccessibility="no"
        />
      </View>

      <View style={styles.brandCopy}>
        {title}
        <AppText
          variant="bodyMedium"
          style={[styles.brandSubtitle, { color: theme.colors.onSurfaceVariant }]}
        >
          {subtitle}
        </AppText>
      </View>
    </View>
  );
};

export const authHeaderTitleStyle = {
  fontWeight: '700' as const,
  letterSpacing: -0.2,
  textAlign: 'center' as const,
};

const styles = StyleSheet.create({
  brandHeader: {
    alignItems: 'center',
    gap: 16,
  },
  brandBadge: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandCopy: {
    alignItems: 'center',
    gap: 4,
  },
  brandSubtitle: {
    textAlign: 'center',
    letterSpacing: 0.15,
  },
});
