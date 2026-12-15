import React, { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from 'react-native-paper';
import { announceForAccessibility } from '../a11y/announce';
import type { AppTheme } from '../theme/theme';
import { AppText } from './AppText';

export interface LiveRegionProps {
  message: string | null | undefined;
  politeness?: 'polite' | 'assertive';
  visible?: boolean;
  tone?: 'info' | 'error';
  testID?: string;
}

export const LiveRegion: React.FC<LiveRegionProps> = ({
  message,
  politeness = 'polite',
  visible = false,
  tone = 'info',
  testID,
}) => {
  const theme = useTheme<AppTheme>();

  useEffect(() => {
    if (message && message.trim().length > 0) {
      announceForAccessibility(message);
    }
  }, [message]);

  const webProps = Platform.OS === 'web' ? ({ 'aria-live': politeness } as Record<string, unknown>) : {};

  if (!message) {
    return (
      <View
        accessibilityLiveRegion={politeness}
        testID={testID}
        style={styles.srOnly}
        {...webProps}
      />
    );
  }

  if (!visible) {
    return (
      <View
        accessibilityLiveRegion={politeness}
        testID={testID}
        style={styles.srOnly}
        {...webProps}
      >
        <AppText variant="bodySmall">{message}</AppText>
      </View>
    );
  }

  const bg = tone === 'error' ? theme.colors.errorContainer : theme.colors.primaryContainer;
  const fg = tone === 'error' ? theme.colors.onErrorContainer : theme.colors.onPrimaryContainer;
  const iconName = tone === 'error' ? 'alert-circle-outline' : 'information-outline';
  const showBorder = theme.custom?.altoContraste ?? false;

  return (
    <View
      accessibilityLiveRegion={politeness}
      accessibilityRole={tone === 'error' ? 'alert' : 'text'}
      testID={testID}
      style={[
        styles.banner,
        {
          backgroundColor: bg,
          borderColor: tone === 'error' ? theme.colors.error : theme.colors.primary,
          borderWidth: showBorder ? theme.custom?.borderWidth ?? 2 : 0,
          borderRadius: theme.custom?.altoContraste ? 8 : 12,
        },
      ]}
      {...webProps}
    >
      <MaterialCommunityIcons
        name={iconName}
        size={18}
        color={fg}
        style={styles.icon}
        accessible={false}
        importantForAccessibility="no"
      />
      <AppText variant="bodySmall" style={[styles.message, { color: fg }]}>
        {message}
      </AppText>
    </View>
  );
};

const styles = StyleSheet.create({
  srOnly: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    overflow: 'hidden',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  icon: {
    flexShrink: 0,
  },
  message: {
    flex: 1,
  },
});
