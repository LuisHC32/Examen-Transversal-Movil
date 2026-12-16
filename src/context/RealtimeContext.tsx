import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { isOnline, subscribeOnline } from '../services/network';
import {
  handleRealtimeNotificationCreated,
  NotificationItem,
} from '../services/notifications';
import { RealtimeClient, RealtimeMode } from '../services/realtime';
import { useAuth } from './AuthContext';
import { useEvents } from './EventsContext';

interface RealtimeContextValue {
  mode: RealtimeMode;
}

const RealtimeContext = createContext<RealtimeContextValue>({ mode: 'disconnected' });

export const RealtimeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, token } = useAuth();
  const { applyRealtimeEnvelope, reconcileNow, refreshExplore } = useEvents();
  const [mode, setMode] = useState<RealtimeMode>(isOnline() ? 'disconnected' : 'offline');

  const applyRef = useRef(applyRealtimeEnvelope);
  const reconcileRef = useRef(reconcileNow);
  const refreshExploreRef = useRef(refreshExplore);

  useEffect(() => {
    applyRef.current = applyRealtimeEnvelope;
  }, [applyRealtimeEnvelope]);

  useEffect(() => {
    reconcileRef.current = reconcileNow;
  }, [reconcileNow]);

  useEffect(() => {
    refreshExploreRef.current = refreshExplore;
  }, [refreshExplore]);

  useEffect(() => {
    if (!user || !token) {
      setMode(isOnline() ? 'disconnected' : 'offline');
      return;
    }

    const client = new RealtimeClient({
      onModeChange: setMode,
      onMessage: (envelope) => {
        if (envelope.type === 'notification.created') {
          const notif = envelope.data?.notification as NotificationItem | undefined;
          if (notif && typeof notif.id === 'number') {
            void handleRealtimeNotificationCreated(notif);
          }
          return;
        }
        if (envelope.type === 'explore.updated') {
          void refreshExploreRef.current();
          return;
        }
        void applyRef.current(envelope);
      },
      onReconcileNeeded: async () => {
        await reconcileRef.current();
        await refreshExploreRef.current();
      },
    });

    client.connect();

    const unsubNet = subscribeOnline((online) => {
      client.handleConnectivityChange(online);
    });

    const appSub = AppState.addEventListener?.('change', (state) => {
      if (state === 'active') {
        client.resume();
      } else {
        client.pause();
      }
    });

    return () => {
      unsubNet();
      appSub?.remove?.();
      client.disconnect();
    };
  }, [user, token]);

  const value = useMemo(() => ({ mode }), [mode]);
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
};

export function useRealtime(): RealtimeContextValue {
  return useContext(RealtimeContext);
}
