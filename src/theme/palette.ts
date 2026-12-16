import type { HexColorPair } from '../a11y/contrast';

export type EventStatusKey =
  | 'borrador'
  | 'publicado'
  | 'en_curso'
  | 'suspendido'
  | 'cancelado'
  | 'finalizado';

export interface StatusVisual {
  background: string;
  foreground: string;
  border: string;
  icon: string;
}

export const NORMAL_STATUS_COLORS: Record<EventStatusKey, StatusVisual> = {
  borrador: {
    background: '#EBEFE9',
    foreground: '#3F4941',
    border: '#6F7A71',
    icon: 'file-document-edit-outline',
  },
  publicado: {
    background: '#C9EBD2',
    foreground: '#193625',
    border: '#476551',
    icon: 'check-circle-outline',
  },
  en_curso: {
    background: '#E3F5EA',
    foreground: '#005230',
    border: '#005230',
    icon: 'play-circle-outline',
  },
  suspendido: {
    background: '#FFF0C2',
    foreground: '#5C3B00',
    border: '#9A6300',
    icon: 'pause-circle-outline',
  },
  cancelado: {
    background: '#FFDAD6',
    foreground: '#93000A',
    border: '#BA1A1A',
    icon: 'close-circle-outline',
  },
  finalizado: {
    background: '#E5E9E3',
    foreground: '#3F4941',
    border: '#6F7A71',
    icon: 'flag-checkered',
  },
};

export const HIGH_CONTRAST_STATUS_COLORS: Record<EventStatusKey, StatusVisual> = {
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
  suspendido: {
    background: '#FFF8E1',
    foreground: '#4A2C00',
    border: '#4A2C00',
    icon: 'pause-circle-outline',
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
  primary: '#005230',
  onPrimary: '#FFFFFF',
  primaryContainer: '#D8F3E1',
  onPrimaryContainer: '#00391F',
  secondary: '#476551',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#C9EBD2',
  onSecondaryContainer: '#193625',
  tertiary: '#8A1C10',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#FFDAD5',
  onTertiaryContainer: '#680200',
  background: '#F7FAF4',
  onBackground: '#181D19',
  surface: '#FFFFFF',
  onSurface: '#181D19',
  surfaceVariant: '#DBE5DB',
  onSurfaceVariant: '#3F4941',
  error: '#BA1A1A',
  onError: '#FFFFFF',
  errorContainer: '#FFDAD6',
  onErrorContainer: '#93000A',
  outline: '#6F7A71',
  outlineVariant: '#BFC9BF',
  inverseSurface: '#2D312E',
  inverseOnSurface: '#EEF2EC',
  inversePrimary: '#86D8A5',
  surfaceDisabled: '#E0E4DE',
  onSurfaceDisabled: '#3F4941',
} as const;

export const HIGH_CONTRAST_COLORS = {
  primary: '#003D1E',
  onPrimary: '#FFFFFF',
  primaryContainer: '#E6F4EA',
  onPrimaryContainer: '#002612',
  secondary: '#133D26',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#E8F5E9',
  onSecondaryContainer: '#00251A',
  tertiary: '#5C0E07',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#FFEBEE',
  onTertiaryContainer: '#4A0404',
  background: '#FFFFFF',
  onBackground: '#000000',
  surface: '#FFFFFF',
  onSurface: '#000000',
  surfaceVariant: '#F1F5EE',
  onSurfaceVariant: '#111827',
  error: '#8B0000',
  onError: '#FFFFFF',
  errorContainer: '#FFEBEE',
  onErrorContainer: '#5C0000',
  outline: '#000000',
  outlineVariant: '#1F2937',
  inverseSurface: '#000000',
  inverseOnSurface: '#FFFFFF',
  inversePrimary: '#86D8A5',
  surfaceDisabled: '#E5E7EB',
  onSurfaceDisabled: '#1F2937',
} as const;

export function getPaletteContrastPairs(altoContraste: boolean): HexColorPair[] {
  const c = altoContraste ? HIGH_CONTRAST_COLORS : NORMAL_COLORS;
  const statusColors = altoContraste ? HIGH_CONTRAST_STATUS_COLORS : NORMAL_STATUS_COLORS;
  const focusRingColor = altoContraste ? '#003D1E' : '#005230';
  const labelPrefix = altoContraste ? 'Alto contraste' : 'Normal';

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
    { name: `${labelPrefix}: anillo de foco sobre fondo`, foreground: focusRingColor, background: c.background, minRatio: 3.0 },
  ];

  (Object.keys(statusColors) as EventStatusKey[]).forEach((status) => {
    const sc = statusColors[status];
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
