import React from 'react';
import { StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from 'react-native-paper';
import type { AppTheme } from '../theme/theme';
import { AppButton } from './AppButton';
import { AppText } from './AppText';

export interface EmptyStateProps {
  icon: string;
  title?: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}) => {
  const theme = useTheme<AppTheme>();
  const borderColor = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.custom.surfaceContainerLow,
          borderColor,
          borderWidth: theme.custom.borderWidth,
          borderRadius: theme.custom.altoContraste ? 10 : 16,
        },
      ]}
    >
      <MaterialCommunityIcons
        name={icon as never}
        size={36}
        color={theme.colors.onSurfaceVariant}
        accessible={false}
        importantForAccessibility="no"
      />
      {title ? (
        <AppText
          variant="titleMedium"
          style={[styles.title, { color: theme.colors.onSurface }]}
        >
          {title}
        </AppText>
      ) : null}
      <AppText
        variant="bodyMedium"
        style={[styles.description, { color: theme.colors.onSurfaceVariant }]}
      >
        {description}
      </AppText>
      {actionLabel && onAction ? (
        <AppButton label={actionLabel} onPress={onAction} style={styles.action} />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 8,
  },
  title: {
    marginTop: 4,
    textAlign: 'center',
    fontWeight: '600',
  },
  description: {
    textAlign: 'center',
  },
  action: {
    marginTop: 8,
    borderRadius: 9999,
    paddingHorizontal: 20,
  },
});
