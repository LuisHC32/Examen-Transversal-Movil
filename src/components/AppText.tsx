import React from 'react';
import { Text, TextProps, useTheme } from 'react-native-paper';
import type { AppTheme } from '../theme/theme';

export type AppTextProps = Omit<TextProps<never>, 'allowFontScaling'>;

export const AppText = React.forwardRef<unknown, AppTextProps>(function AppText(
  { maxFontSizeMultiplier, ...rest },
  ref
) {
  const theme = useTheme<AppTheme>();
  const scale = theme.custom?.escalaTexto ?? 'normal';
  const defaultMax = scale === 'muy_grande' ? 2.5 : 2;

  return (
    <Text
      ref={ref as never}
      {...rest}
      allowFontScaling
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? defaultMax}
    />
  );
});
