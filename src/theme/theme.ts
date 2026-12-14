import { MD3LightTheme, configureFonts, MD3Theme } from 'react-native-paper';
import type { MD3Typescale, MD3TypescaleKey } from 'react-native-paper/lib/typescript/types';
import type { HexColorPair } from '../a11y/contrast';
import type { TextScale } from '../types/Preferences';

export const MIN_TOUCH = 44;

export type EventStatusKey = 'borrador' | 'publicado' | 'en_curso' | 'cancelado' | 'finalizado';

export interface StatusVisual {
  background: string;
  foreground: string;
  border: string;
  icon: string;
}

export interface AppCustomTokens {
  altoContraste: boolean;
  escalaTexto: TextScale;
  borderWidth: number;
  focusRingColor: string;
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

const NORMAL_STATUS_COLORS: Record<EventStatusKey, StatusVisual> = {
  borrador: {
    background: '#E2E8F0',
    foreground: '#1E293B',
    border: '#64748B',
    icon: 'file-document-edit-outline',
  },
  publicado: {
    background: '#DCFCE7',
    foreground: '#14532D',
    border: '#15803D',
    icon: 'check-circle-outline',
  },
  en_curso: {
    background: '#DBEAFE',
    foreground: '#1E3A8A',
    border: '#1D4ED8',
    icon: 'play-circle-outline',
  },
  cancelado: {
    background: '#FEE2E2',
    foreground: '#7F1D1D',
    border: '#B91C1C',
    icon: 'close-circle-outline',
  },
  finalizado: {
    background: '#F1F5F9',
    foreground: '#334155',
    border: '#475569',
    icon: 'flag-checkered',
  },
};

const HIGH_CONTRAST_STATUS_COLORS: Record<EventStatusKey, StatusVisual> = {
  borrador: {
    background: '#FFFFFF',
    foreground: '#000000',
    border: '#000000',
    icon: 'file-document-edit-outline',
  },
  publicado: {
    background: '#E8F5E9',
    foreground: '#003D14',
    border: '#003D14',
    icon: 'check-circle-outline',
  },
  en_curso: {
    background: '#E0E7FF',
    foreground: '#001A66',
    border: '#001A66',
    icon: 'play-circle-outline',
  },
  cancelado: {
    background: '#FFEBEE',
    foreground: '#660000',
    border: '#660000',
    icon: 'close-circle-outline',
  },
  finalizado: {
    background: '#F3F4F6',
    foreground: '#000000',
    border: '#000000',
    icon: 'flag-checkered',
  },
};

export const NORMAL_COLORS = {
  primary: '#1D4ED8',
  onPrimary: '#FFFFFF',
  primaryContainer: '#DBEAFE',
  onPrimaryContainer: '#1E3A8A',
  secondary: '#0F766E',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#CCFBF1',
  onSecondaryContainer: '#115E59',
  tertiary: '#6D28D9',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#EDE9FE',
  onTertiaryContainer: '#4C1D95',
  background: '#F8FAFC',
  onBackground: '#0F172A',
  surface: '#FFFFFF',
  onSurface: '#0F172A',
  surfaceVariant: '#E2E8F0',
  onSurfaceVariant: '#334155',
  error: '#B91C1C',
  onError: '#FFFFFF',
  errorContainer: '#FEE2E2',
  onErrorContainer: '#7F1D1D',
  outline: '#64748B',
  outlineVariant: '#94A3B8',
  inverseSurface: '#0F172A',
  inverseOnSurface: '#F8FAFC',
  inversePrimary: '#93C5FD',
  surfaceDisabled: '#E2E8F0',
  onSurfaceDisabled: '#475569',
};

export const HIGH_CONTRAST_COLORS = {
  primary: '#002B7F',
  onPrimary: '#FFFFFF',
  primaryContainer: '#E0E7FF',
  onPrimaryContainer: '#001A4D',
  secondary: '#004D40',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#E0F2F1',
  onSecondaryContainer: '#00251A',
  tertiary: '#3B0764',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#F3E8FF',
  onTertiaryContainer: '#2E0249',
  background: '#FFFFFF',
  onBackground: '#000000',
  surface: '#FFFFFF',
  onSurface: '#000000',
  surfaceVariant: '#F1F5F9',
  onSurfaceVariant: '#111827',
  error: '#8B0000',
  onError: '#FFFFFF',
  errorContainer: '#FFEBEE',
  onErrorContainer: '#5C0000',
  outline: '#000000',
  outlineVariant: '#1F2937',
  inverseSurface: '#000000',
  inverseOnSurface: '#FFFFFF',
  inversePrimary: '#BFDBFE',
  surfaceDisabled: '#E5E7EB',
  onSurfaceDisabled: '#1F2937',
};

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
      focusRingColor: altoContraste ? '#002B7F' : '#1D4ED8',
      statusColors: altoContraste ? HIGH_CONTRAST_STATUS_COLORS : NORMAL_STATUS_COLORS,
    },
  };
}

export const normalTheme = createTheme({ altoContraste: false, escalaTexto: 'normal' });
export const highContrastTheme = createTheme({ altoContraste: true, escalaTexto: 'normal' });

export function getThemeContrastPairs(theme: AppTheme): HexColorPair[] {
  const c = theme.colors;
  const labelPrefix = theme.custom.altoContraste ? 'Alto contraste' : 'Normal';
  const pairs: HexColorPair[] = [
    { name: `${labelPrefix}: texto sobre fondo`, foreground: c.onBackground, background: c.background, minRatio: 4.5 },
    { name: `${labelPrefix}: texto sobre superficie`, foreground: c.onSurface, background: c.surface, minRatio: 4.5 },
    { name: `${labelPrefix}: texto secundario sobre superficie`, foreground: c.onSurfaceVariant, background: c.surface, minRatio: 4.5 },
    { name: `${labelPrefix}: texto secundario sobre variante`, foreground: c.onSurfaceVariant, background: c.surfaceVariant, minRatio: 4.5 },
    { name: `${labelPrefix}: botón primario`, foreground: c.onPrimary, background: c.primary, minRatio: 4.5 },
    { name: `${labelPrefix}: contenedor primario`, foreground: c.onPrimaryContainer, background: c.primaryContainer, minRatio: 4.5 },
    { name: `${labelPrefix}: botón secundario`, foreground: c.onSecondary, background: c.secondary, minRatio: 4.5 },
    { name: `${labelPrefix}: contenedor secundario`, foreground: c.onSecondaryContainer, background: c.secondaryContainer, minRatio: 4.5 },
    { name: `${labelPrefix}: error`, foreground: c.onError, background: c.error, minRatio: 4.5 },
    { name: `${labelPrefix}: contenedor de error`, foreground: c.onErrorContainer, background: c.errorContainer, minRatio: 4.5 },
    { name: `${labelPrefix}: texto de error sobre superficie`, foreground: c.error, background: c.surface, minRatio: 4.5 },
    { name: `${labelPrefix}: snackbar inverso`, foreground: c.inverseOnSurface, background: c.inverseSurface, minRatio: 4.5 },
    { name: `${labelPrefix}: texto deshabilitado informativo`, foreground: c.onSurfaceDisabled, background: c.surfaceDisabled, minRatio: 4.5 },
    { name: `${labelPrefix}: borde sobre superficie`, foreground: c.outline, background: c.surface, minRatio: 3.0 },
    { name: `${labelPrefix}: anillo de foco sobre fondo`, foreground: theme.custom.focusRingColor, background: c.background, minRatio: 3.0 },
  ];

  (Object.keys(theme.custom.statusColors) as EventStatusKey[]).forEach((status) => {
    const sc = theme.custom.statusColors[status];
    pairs.push({
      name: `${labelPrefix}: chip estado ${status}`,
      foreground: sc.foreground,
      background: sc.background,
      minRatio: 4.5,
    });
    pairs.push({
      name: `${labelPrefix}: borde chip ${status}`,
      foreground: sc.border,
      background: c.surface,
      minRatio: 3.0,
    });
  });

  return pairs;
}
