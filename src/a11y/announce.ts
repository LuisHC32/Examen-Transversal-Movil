import { AccessibilityInfo } from 'react-native';

export function announceForAccessibility(message: string): void {
  const trimmed = message.trim();
  if (!trimmed) return;
  try {
    AccessibilityInfo.announceForAccessibility(trimmed);
  } catch {
    // En entornos donde no existe implementación nativa no debe fallar la app
  }
}
