import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AUTH_MESSAGES } from '../constants/messages';
import { resetUnauthorizedGuard, setUnauthorizedHandler } from '../services/api';
import { fetchCurrentUser, loginUser, registerUser } from '../services/auth';
import { isOnline, listenNetInfo } from '../services/network';
import {
  configureNotificationHandler,
  registerForPushNotifications,
  unregisterDevicePush,
} from '../services/notifications';
import { cancelAllLocalReminders } from '../services/reminders';
import { clearSession, loadSession, updateStoredUser } from '../services/session';
import type { AuthUser } from '../types/Preferences';
import { usePreferences } from './PreferencesContext';

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  sessionMessage: string | null;
  clearSessionMessage: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (nombre: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: (user: AuthUser) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUserState] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);
  const { reloadPreferences, resetPreferencesInMemory } = usePreferences();

  const handleForcedLogout = useCallback(async () => {
    await cancelAllLocalReminders().catch(() => undefined);
    await clearSession();
    setUserState(null);
    setToken(null);
    resetPreferencesInMemory();
    setSessionMessage(AUTH_MESSAGES.sessionExpired);
  }, [resetPreferencesInMemory]);

  useEffect(() => {
    configureNotificationHandler();
    setUnauthorizedHandler(handleForcedLogout);
    const unsubNet = listenNetInfo();

    let mounted = true;
    (async () => {
      try {
        const stored = await loadSession();
        if (!mounted) return;
        if (stored.token && stored.user) {
          resetUnauthorizedGuard();
          setToken(stored.token);
          setUserState(stored.user);
          await reloadPreferences();

          if (isOnline()) {
            try {
              const fresh = await fetchCurrentUser();
              if (mounted) {
                setUserState(fresh);
              }
              void registerForPushNotifications();
            } catch {
              // Si falló con 401, el manejador ya cerró sesión; si fue red, conservar caché
            }
          }
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    })();

    return () => {
      mounted = false;
      setUnauthorizedHandler(null);
      unsubNet();
    };
  }, [handleForcedLogout, reloadPreferences]);

  const login = useCallback(
    async (email: string, password: string) => {
      setSessionMessage(null);
      const data = await loginUser(email, password);
      setToken(data.token);
      setUserState(data.user);
      await reloadPreferences();
      void registerForPushNotifications();
    },
    [reloadPreferences]
  );

  const register = useCallback(
    async (nombre: string, email: string, password: string) => {
      setSessionMessage(null);
      const data = await registerUser(nombre, email, password);
      setToken(data.token);
      setUserState(data.user);
      await reloadPreferences();
      void registerForPushNotifications();
    },
    [reloadPreferences]
  );

  const logout = useCallback(async () => {
    if (isOnline()) {
      await unregisterDevicePush();
    }
    await cancelAllLocalReminders().catch(() => undefined);
    await clearSession();
    setUserState(null);
    setToken(null);
    resetPreferencesInMemory();
  }, [resetPreferencesInMemory]);

  const refreshUser = useCallback(async () => {
    const fresh = await fetchCurrentUser();
    setUserState(fresh);
  }, []);

  const setUser = useCallback(async (nextUser: AuthUser) => {
    await updateStoredUser(nextUser);
    setUserState(nextUser);
  }, []);

  const clearSessionMessage = useCallback(() => {
    setSessionMessage(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      loading,
      sessionMessage,
      clearSessionMessage,
      login,
      register,
      logout,
      refreshUser,
      setUser,
    }),
    [user, token, loading, sessionMessage, clearSessionMessage, login, register, logout, refreshUser, setUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe usarse dentro de AuthProvider.');
  }
  return ctx;
}
