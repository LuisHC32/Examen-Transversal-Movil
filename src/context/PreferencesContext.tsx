import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  fetchAndCachePreferences,
  loadLocalPreferences,
  savePreferences,
} from '../services/preferences';
import { AppTheme, createTheme } from '../theme/theme';
import { DEFAULT_PREFERENCES, UserPreferences } from '../types/Preferences';

interface PreferencesContextValue {
  preferences: UserPreferences;
  theme: AppTheme;
  reduceMotion: boolean;
  updatePreferences: (patch: Partial<Omit<UserPreferences, 'updatedAt'>>) => Promise<UserPreferences>;
  reloadPreferences: () => Promise<void>;
  resetPreferencesInMemory: () => void;
}

const PreferencesContext = createContext<PreferencesContextValue | undefined>(undefined);

export const PreferencesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [preferences, setPreferences] = useState<UserPreferences>({ ...DEFAULT_PREFERENCES });
  const [systemReduceMotion, setSystemReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setSystemReduceMotion(Boolean(enabled));
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      if (active) setSystemReduceMotion(Boolean(enabled));
    });

    return () => {
      active = false;
      sub?.remove?.();
    };
  }, []);

  const reloadPreferences = useCallback(async () => {
    const local = await loadLocalPreferences();
    setPreferences(local);
    const remote = await fetchAndCachePreferences();
    setPreferences(remote);
  }, []);

  const updatePreferences = useCallback(
    async (patch: Partial<Omit<UserPreferences, 'updatedAt'>>) => {
      const next = await savePreferences(patch);
      setPreferences(next);
      return next;
    },
    []
  );

  const resetPreferencesInMemory = useCallback(() => {
    setPreferences({ ...DEFAULT_PREFERENCES });
  }, []);

  const theme = useMemo(
    () =>
      createTheme({
        altoContraste: preferences.altoContraste,
        escalaTexto: preferences.escalaTexto,
      }),
    [preferences.altoContraste, preferences.escalaTexto]
  );

  const reduceMotion = systemReduceMotion || preferences.reducirMovimiento;

  const value = useMemo<PreferencesContextValue>(
    () => ({
      preferences,
      theme,
      reduceMotion,
      updatePreferences,
      reloadPreferences,
      resetPreferencesInMemory,
    }),
    [preferences, theme, reduceMotion, updatePreferences, reloadPreferences, resetPreferencesInMemory]
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
};

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences debe usarse dentro de PreferencesProvider.');
  }
  return ctx;
}
