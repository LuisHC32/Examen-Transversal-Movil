import { useEffect, useRef } from 'react';
import { AccessibilityInfo, findNodeHandle, Platform } from 'react-native';

export function useFocusOnMount<T = unknown>() {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') {
      const node = ref.current as { focus?: () => void } | null;
      node?.focus?.();
      return;
    }

    try {
      const tag = findNodeHandle(ref.current as Parameters<typeof findNodeHandle>[0]);
      if (tag) {
        AccessibilityInfo.setAccessibilityFocus(tag);
      }
    } catch {
      // Ignorar en entornos de prueba sin nodo nativo
    }
  }, []);

  return ref;
}
