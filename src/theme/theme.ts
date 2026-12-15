import { MD3LightTheme, configureFonts, MD3Theme } from 'react-native-paper';
import type { MD3Typescale, MD3TypescaleKey } from 'react-native-paper/lib/typescript/types';
import type { HexColorPair } from '../a11y/contrast';
import type { TextScale } from '../types/Preferences';
import {
  EventStatusKey,
  getPaletteContrastPairs,
  HIGH_CONTRAST_COLORS,
  HIGH_CONTRAST_STATUS_COLORS,
  NORMAL_COLORS,
  NORMAL_STATUS_COLORS,
  StatusVisual,
} from './palette';

export {
  EventStatusKey,
  getPaletteContrastPairs,
  HIGH_CONTRAST_COLORS,
  HIGH_CONTRAST_STATUS_COLORS,
  NORMAL_COLORS,
  NORMAL_STATUS_COLORS,
  StatusVisual,
};

export const MIN_TOUCH = 44;

export interface AppCustomTokens {
  altoContraste: boolean;
  escalaTexto: TextScale;
  borderWidth: number;
  focusRingColor: string;
  primaryPressed: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  placeholderColor: string;
  tertiaryHoverBg: string;
  statusColors: Record<EventStatusKey, StatusVisual>;
}

export type AppTheme = MD3Theme & {
  custom: AppCustomTokens;
};

const SCALE_FACTORS: Record<TextScale, number> = {
  normal: 1,
  grande: 1.15,
  muy_grande: 1.3,
};

function buildScaledFonts(scale: TextScale): MD3Typescale {
  const factor = SCALE_FACTORS[scale];
  const baseFonts = configureFonts({ isV3: true });
  if (factor === 1) {
    return baseFonts;
  }

  const config: Partial<Record<MD3TypescaleKey, { fontSize: number; lineHeight: number }>> = {};
  (Object.keys(baseFonts) as MD3TypescaleKey[]).forEach((key) => {
    const entry = baseFonts[key];
    if (entry && typeof entry === 'object' && 'fontSize' in entry && 'lineHeight' in entry) {
      config[key] = {
        fontSize: Math.round(entry.fontSize * factor * 10) / 10,
        lineHeight: Math.round(entry.lineHeight * factor * 10) / 10,
      };
    }
  });

  return configureFonts({ isV3: true, config });
}

export function createTheme(opts?: {
  altoContraste?: boolean;
  escalaTexto?: TextScale;
}): AppTheme {
  const altoContraste = opts?.altoContraste ?? false;
  const escalaTexto: TextScale = opts?.escalaTexto ?? 'normal';
  const palette = altoContraste ? HIGH_CONTRAST_COLORS : NORMAL_COLORS;

  return {
    ...MD3LightTheme,
    roundness: altoContraste ? 4 : 10,
    fonts: buildScaledFonts(escalaTexto),
    colors: {
      ...MD3LightTheme.colors,
      ...palette,
    },
    custom: {
      altoContraste,
      escalaTexto,
      borderWidth: altoContraste ? 2 : 1,
      focusRingColor: altoContraste ? '#003D1E' : '#005230',
      primaryPressed: altoContraste ? '#002612' : '#146C43',
      surfaceContainerLow: altoContraste ? '#FFFFFF' : '#F1F5EE',
      surfaceContainer: altoContraste ? '#F1F5EE' : '#EBEFE9',
      surfaceContainerHigh: altoContraste ? '#E5E7EB' : '#E5E9E3',
      placeholderColor: altoContraste ? '#111827' : '#556157',
      tertiaryHoverBg: altoContraste ? '#E8F5E9' : 'rgba(201, 235, 210, 0.4)',
      statusColors: altoContraste ? HIGH_CONTRAST_STATUS_COLORS : NORMAL_STATUS_COLORS,
    },
  };
}

export const normalTheme = createTheme({ altoContraste: false, escalaTexto: 'normal' });
export const highContrastTheme = createTheme({ altoContraste: true, escalaTexto: 'normal' });

export function getThemeContrastPairs(theme: AppTheme): HexColorPair[] {
  return getPaletteContrastPairs(theme.custom.altoContraste);
}
