import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Card, Switch, useTheme } from 'react-native-paper';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { LiveRegion } from '../components/LiveRegion';
import { CALENDAR_MESSAGES } from '../constants/messages';
import { useAuth } from '../context/AuthContext';
import { useEvents } from '../context/EventsContext';
import { ApiError } from '../services/api';
import {
  CalendarConnectionInfo,
  CalendarProviderName,
  connectCalendarProvider,
  disconnectCalendarProvider,
  exportAllEventsIcs,
  fetchCalendarConnections,
  importFromCalendarProvider,
  pickAndImportIcsFile,
  setCalendarAutoSync,
  syncCalendarProvider,
} from '../services/calendars';
import { formatDateTimeCL } from '../services/dates';
import { isOnline } from '../services/network';
import { AppTheme, MIN_TOUCH } from '../theme/theme';

const DEFAULT_CONNECTIONS: CalendarConnectionInfo[] = [
  {
    provider: 'google',
    modo: 'sandbox',
    conectado: false,
    cuenta: null,
    autoSync: false,
    ultimaSync: null,
  },
  {
    provider: 'outlook',
    modo: 'sandbox',
    conectado: false,
    cuenta: null,
    autoSync: false,
    ultimaSync: null,
  },
];

export const CalendarsScreen: React.FC = () => {
  const theme = useTheme<AppTheme>();
  const { user } = useAuth();
  let refreshEvents: (() => Promise<void>) | null = null;
  try {
    refreshEvents = useEvents().refreshEvents;
  } catch {
    refreshEvents = null;
  }
  const headerRef = useFocusOnMount();

  const [connections, setConnections] = useState<CalendarConnectionInfo[]>(DEFAULT_CONNECTIONS);
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryProvider, setRetryProvider] = useState<CalendarProviderName | null>(null);

  const isPremium = user?.plan === 'premium';

  const loadConnections = useCallback(async () => {
    if (!isOnline()) return;
    try {
      const list = await fetchCalendarConnections();
      setConnections(list);
    } catch {
      // Conservar último estado
    }
  }, []);

  useEffect(() => {
    void loadConnections();
  }, [loadConnections]);

  const handleConnect = async (provider: CalendarProviderName) => {
    setErrorMessage(null);
    setStatusMessage(null);
    setRetryProvider(null);
    setBusyProvider(provider);
    try {
      const res = await connectCalendarProvider(provider);
      setConnections(res.connections);
      setStatusMessage(
        res.modo === 'sandbox'
          ? CALENDAR_MESSAGES.sandboxConnected
          : `${CALENDAR_MESSAGES.providerNames[provider]}: ${CALENDAR_MESSAGES.realConnected}`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudo conectar el calendario.'
      );
    } finally {
      setBusyProvider(null);
    }
  };

  const handleDisconnect = async (provider: CalendarProviderName) => {
    setErrorMessage(null);
    setBusyProvider(provider);
    try {
      await disconnectCalendarProvider(provider);
      await loadConnections();
      setStatusMessage(`${CALENDAR_MESSAGES.providerNames[provider]} desconectado.`);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudo desconectar el calendario.'
      );
    } finally {
      setBusyProvider(null);
    }
  };

  const handleToggleAutoSync = async (provider: CalendarProviderName, nextValue: boolean) => {
    setErrorMessage(null);
    if (!isPremium && nextValue) {
      setErrorMessage(CALENDAR_MESSAGES.premiumOnly);
      return;
    }
    setBusyProvider(provider);
    try {
      const updated = await setCalendarAutoSync(provider, nextValue);
      setConnections((prev) =>
        prev.map((c) => (c.provider === provider ? { ...c, autoSync: updated.autoSync } : c))
      );
      setStatusMessage(
        updated.autoSync
          ? 'Sincronización automática activada.'
          : 'Sincronización automática desactivada.'
      );
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudo actualizar la sincronización automática.'
      );
    } finally {
      setBusyProvider(null);
    }
  };

  const handleSyncNow = async (provider: CalendarProviderName) => {
    setErrorMessage(null);
    setRetryProvider(null);
    setBusyProvider(provider);
    try {
      const res = await syncCalendarProvider(provider);
      await loadConnections();
      setStatusMessage(CALENDAR_MESSAGES.syncSummary(res.sincronizados, res.errores));
    } catch (err) {
      if (err instanceof ApiError && err.status === 502) {
        setRetryProvider(provider);
        setErrorMessage(
          CALENDAR_MESSAGES.providerUnavailable(CALENDAR_MESSAGES.providerNames[provider])
        );
      } else {
        setErrorMessage(
          err instanceof ApiError ? err.message : 'No se pudo sincronizar el calendario.'
        );
      }
    } finally {
      setBusyProvider(null);
    }
  };

  const handleImportProvider = async (provider: CalendarProviderName) => {
    setErrorMessage(null);
    setRetryProvider(null);
    setBusyProvider(provider);
    try {
      const desde = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
      const hasta = new Date(Date.now() + 180 * 24 * 3600 * 1000).toISOString();
      const res = await importFromCalendarProvider(provider, desde, hasta);
      await refreshEvents?.();
      await loadConnections();
      setStatusMessage(CALENDAR_MESSAGES.importSummary(res.creados, res.actualizados, res.omitidos));
    } catch (err) {
      if (err instanceof ApiError && err.status === 502) {
        setRetryProvider(provider);
        setErrorMessage(
          CALENDAR_MESSAGES.providerUnavailable(CALENDAR_MESSAGES.providerNames[provider])
        );
      } else {
        setErrorMessage(
          err instanceof ApiError ? err.message : 'No se pudieron importar eventos.'
        );
      }
    } finally {
      setBusyProvider(null);
    }
  };

  const handleImportIcs = async () => {
    setErrorMessage(null);
    setBusyProvider('ics');
    try {
      const res = await pickAndImportIcsFile();
      if (!res) return;
      await refreshEvents?.();
      setStatusMessage(CALENDAR_MESSAGES.importSummary(res.creados, res.actualizados, res.omitidos));
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudo importar el archivo .ics.'
      );
    } finally {
      setBusyProvider(null);
    }
  };

  const handleExportAllIcs = async () => {
    setErrorMessage(null);
    if (!isPremium) {
      setErrorMessage(CALENDAR_MESSAGES.premiumOnly);
      return;
    }
    setBusyProvider('ics-export');
    try {
      await exportAllEventsIcs();
      setStatusMessage('Archivo .ics con todos tus eventos generado.');
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudo exportar el archivo .ics.'
      );
    } finally {
      setBusyProvider(null);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      contentContainerStyle={styles.content}
    >
      <AppText
        ref={headerRef as never}
        variant="headlineSmall"
        accessibilityRole="header"
        style={[styles.header, { color: theme.colors.onBackground }]}
      >
        {CALENDAR_MESSAGES.title}
      </AppText>

      {statusMessage ? (
        <LiveRegion
          message={statusMessage}
          visible
          politeness="polite"
          testID="calendars-status"
        />
      ) : null}

      {errorMessage ? (
        <View>
          <LiveRegion
            message={errorMessage}
            visible
            politeness="assertive"
            tone="error"
            testID="calendars-error"
          />
          {retryProvider ? (
            <AppButton
              label="Reintentar sincronización"
              mode="outlined"
              onPress={() => void handleSyncNow(retryProvider)}
              testID="calendars-retry-btn"
              style={styles.retryBtn}
            />
          ) : null}
        </View>
      ) : null}

      {connections.map((conn) => {
        const providerName = CALENDAR_MESSAGES.providerNames[conn.provider];
        const statusText = !conn.conectado
          ? CALENDAR_MESSAGES.notConnected
          : conn.modo === 'sandbox'
            ? CALENDAR_MESSAGES.sandboxConnected
            : CALENDAR_MESSAGES.realConnected;
        const isBusy = busyProvider === conn.provider;

        return (
          <Card
            key={conn.provider}
            style={[
              styles.card,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.outline,
                borderWidth: theme.custom.borderWidth,
              },
            ]}
          >
            <Card.Content>
              <AppText variant="titleMedium" accessibilityRole="header">
                {providerName}
              </AppText>
              <AppText
                variant="bodyMedium"
                style={[styles.statusLine, { color: theme.colors.onSurfaceVariant }]}
                testID={`cal-status-${conn.provider}`}
              >
                {statusText}
              </AppText>
              {conn.ultimaSync ? (
                <AppText variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  Última sincronización: {formatDateTimeCL(conn.ultimaSync)}
                </AppText>
              ) : null}

              <View style={styles.actionsColumn}>
                {!conn.conectado ? (
                  <AppButton
                    label={`${CALENDAR_MESSAGES.connect} ${providerName}`}
                    loading={isBusy}
                    onPress={() => void handleConnect(conn.provider)}
                    testID={`cal-connect-${conn.provider}`}
                  />
                ) : (
                  <>
                    <AppButton
                      label={CALENDAR_MESSAGES.syncNow}
                      icon="sync"
                      loading={isBusy}
                      onPress={() => void handleSyncNow(conn.provider)}
                      testID={`cal-sync-${conn.provider}`}
                    />
                    <AppButton
                      label={CALENDAR_MESSAGES.importNow}
                      icon="download"
                      mode="outlined"
                      loading={isBusy}
                      onPress={() => void handleImportProvider(conn.provider)}
                      testID={`cal-import-${conn.provider}`}
                    />

                    <View style={styles.switchRow}>
                      <View style={styles.switchLabelWrap}>
                        <AppText variant="bodyMedium">{CALENDAR_MESSAGES.autoSyncLabel}</AppText>
                        {!isPremium ? (
                          <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                            {CALENDAR_MESSAGES.availableInPremium}
                          </AppText>
                        ) : null}
                      </View>
                      <Switch
                        value={conn.autoSync}
                        disabled={!isPremium || isBusy}
                        onValueChange={(val) => void handleToggleAutoSync(conn.provider, val)}
                        accessibilityRole="switch"
                        accessibilityLabel={`${CALENDAR_MESSAGES.autoSyncLabel} en ${providerName}`}
                        accessibilityState={{ checked: conn.autoSync, disabled: !isPremium }}
                        testID={`cal-autosync-${conn.provider}`}
                      />
                    </View>

                    <AppButton
                      label={CALENDAR_MESSAGES.disconnect}
                      mode="outlined"
                      danger
                      loading={isBusy}
                      onPress={() => void handleDisconnect(conn.provider)}
                      testID={`cal-disconnect-${conn.provider}`}
                    />
                  </>
                )}
              </View>
            </Card.Content>
          </Card>
        );
      })}

      <Card
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.outline,
            borderWidth: theme.custom.borderWidth,
          },
        ]}
      >
        <Card.Content>
          <AppText variant="titleMedium" accessibilityRole="header" style={styles.sectionTitle}>
            Archivos iCalendar (.ics)
          </AppText>
          <View style={styles.actionsColumn}>
            <AppButton
              label={CALENDAR_MESSAGES.importIcs}
              icon="file-import-outline"
              loading={busyProvider === 'ics'}
              onPress={() => void handleImportIcs()}
              testID="cal-import-ics"
            />
            <AppButton
              label={CALENDAR_MESSAGES.exportAllIcs}
              icon="file-export-outline"
              mode="outlined"
              disabled={!isPremium}
              loading={busyProvider === 'ics-export'}
              onPress={() => void handleExportAllIcs()}
              testID="cal-export-all-ics"
            />
            {!isPremium ? (
              <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                Exportación masiva: {CALENDAR_MESSAGES.availableInPremium}. Puedes exportar cada
                evento de forma individual desde su detalle.
              </AppText>
            ) : null}
          </View>
        </Card.Content>
      </Card>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  header: { marginBottom: 12 },
  card: { marginBottom: 14 },
  statusLine: { marginTop: 4, marginBottom: 8 },
  sectionTitle: { marginBottom: 10 },
  actionsColumn: { gap: 10, marginTop: 10 },
  retryBtn: { marginBottom: 12 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: MIN_TOUCH,
    paddingVertical: 4,
  },
  switchLabelWrap: { flex: 1, marginRight: 12 },
});
