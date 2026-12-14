import { useCallback, useState } from 'react';
import type { ViewStyle } from 'react-native';
import { useTheme } from 'react-native-paper';
import type { AppTheme } from '../theme/theme';

export function useFocusRing(): {
  focused: boolean;
  focusHandlers: {
    onFocus: () => void;
    onBlur: () => void;
  };
  focusRingStyle: ViewStyle | undefined;
} {
  const theme = useTheme<AppTheme>();
  const [focused, setFocused] = useState(false);

  const onFocus = useCallback(() => setFocused(true), []);
  const onBlur = useCallback(() => setFocused(false), []);

  const focusRingStyle: ViewStyle | undefined = focused
    ? ({
        outlineWidth: 3,
        outlineStyle: 'solid',
        outlineOffset: 2,
        outlineColor: theme.custom?.focusRingColor ?? '#1D4ED8',
      } as ViewStyle)
    : undefined;

  return {
    focused,
    focusHandlers: { onFocus, onBlur },
    focusRingStyle,
  };
}
