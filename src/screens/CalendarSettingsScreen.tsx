import React, { useCallback, useContext, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { NavigationContext } from '@react-navigation/native';
import { Switch, useTheme } from 'react-native-paper';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { useFocusRing } from '../a11y/useFocusRing';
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

export const CalendarSettingsScreen: React.FC = () => {
  const theme = useTheme<AppTheme>();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const navigation = useContext(NavigationContext);
  const { user } = useAuth();
  let refreshEvents: (() => Promise<void>) | null = null;
  try {
    refreshEvents = useEvents().refreshEvents;
  } catch {
    refreshEvents = null;
  }

  const headerRef = useFocusOnMount();
  const backFocus = useFocusRing();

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
      if (res.modo === 'sandbox') {
        setStatusMessage(CALENDAR_MESSAGES.sandboxConnected);
      } else {
        const isNowConnected = res.connections.some(
          (c) => c.provider === provider && c.conectado
        );
        if (isNowConnected) {
          setStatusMessage(
            `${CALENDAR_MESSAGES.providerNames[provider]}: ${CALENDAR_MESSAGES.realConnected}`
          );
        } else {
          setErrorMessage(
            `No se completó la autorización con ${CALENDAR_MESSAGES.providerNames[provider]}.`
          );
        }
      }
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'ERR_WEB_BROWSER_BLOCKED') {
        setErrorMessage(
          'El navegador bloqueó la ventana de inicio de sesión. Permite las ventanas emergentes para este sitio e inténtalo de nuevo.'
        );
      } else {
        setErrorMessage(
          err instanceof ApiError ? err.message : 'No se pudo conectar el calendario.'
        );
      }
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
        err instanceof ApiError
          ? err.message
          : 'No se pudo actualizar la sincronización automática.'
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
      setStatusMessage(
        CALENDAR_MESSAGES.importSummary(res.creados, res.actualizados, res.omitidos)
      );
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
      setStatusMessage(
        CALENDAR_MESSAGES.importSummary(res.creados, res.actualizados, res.omitidos)
      );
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

  const subtleBorderColor = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;
  const cardRadius = theme.custom.altoContraste ? 12 : 24;

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Contextual Sticky Top App Bar */}
      <View
        style={[
          styles.topAppBarOuter,
          {
            backgroundColor: theme.colors.background,
            borderBottomColor: subtleBorderColor,
            borderBottomWidth: theme.custom.borderWidth,
            paddingTop: 10 + insets.top,
          },
        ]}
      >
        <View style={styles.topAppBarInner}>
          <Pressable
            onPress={() => navigation?.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Volver a Calendario"
            testID="cal-settings-back"
            {...backFocus.focusHandlers}
            style={({ pressed }) => [
              styles.iconButton,
              {
                backgroundColor: pressed ? theme.custom.surfaceContainer : 'transparent',
              },
              backFocus.focusRingStyle,
            ]}
          >
            <MaterialCommunityIcons
              name="arrow-left"
              size={22}
              color={theme.colors.onSurface}
              accessible={false}
              importantForAccessibility="no"
            />
          </Pressable>

          <AppText
            ref={headerRef as never}
            variant="titleLarge"
            accessibilityRole="header"
            numberOfLines={1}
            style={[styles.topBarTitle, { color: theme.colors.onSurface }]}
          >
            Sincronización y exportación
          </AppText>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 32 + insets.bottom },
        ]}
      >
        <AppText variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
          Conecta Google Calendar o Outlook para sincronizar tus eventos, o importa archivos .ics.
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
          <View style={styles.errorWrap}>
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
                style={styles.pillButton}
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
          const providerIcon =
            conn.provider === 'google' ? 'google' : 'microsoft-outlook';

          return (
            <View
              key={conn.provider}
              style={[
                styles.configCard,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: subtleBorderColor,
                  borderWidth: theme.custom.borderWidth,
                  borderRadius: cardRadius,
                },
              ]}
            >
              <View style={styles.providerHeader}>
                <View
                  style={[
                    styles.providerIconBadge,
                    {
                      backgroundColor: conn.conectado
                        ? theme.colors.secondaryContainer
                        : theme.custom.surfaceContainerLow,
                    },
                  ]}
                  accessible={false}
                  importantForAccessibility="no-hide-descendants"
                >
                  <MaterialCommunityIcons
                    name={providerIcon}
                    size={20}
                    color={
                      conn.conectado
                        ? theme.colors.onSecondaryContainer
                        : theme.colors.onSurfaceVariant
                    }
                    accessible={false}
                    importantForAccessibility="no"
                  />
                </View>

                <View style={styles.providerMeta}>
                  <AppText
                    variant="titleMedium"
                    accessibilityRole="header"
                    style={[styles.cardTitle, { color: theme.colors.onSurface }]}
                  >
                    {providerName}
                  </AppText>
                  <AppText
                    variant="bodySmall"
                    style={{ color: theme.colors.onSurfaceVariant }}
                    testID={`cal-status-${conn.provider}`}
                  >
                    {statusText}
                  </AppText>
                </View>

                <View
                  style={[
                    styles.connectionBadge,
                    {
                      backgroundColor: conn.conectado
                        ? theme.colors.secondaryContainer
                        : theme.custom.surfaceContainerHigh,
                    },
                  ]}
                >
                  <AppText
                    variant="labelSmall"
                    style={{
                      color: conn.conectado
                        ? theme.colors.onSecondaryContainer
                        : theme.colors.onSurfaceVariant,
                      fontWeight: '600',
                    }}
                  >
                    {conn.conectado ? 'Conectado' : 'Sin conectar'}
                  </AppText>
                </View>
              </View>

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
                    style={styles.pillButton}
                  />
                ) : (
                  <>
                    <AppButton
                      label={CALENDAR_MESSAGES.syncNow}
                      icon="sync"
                      loading={isBusy}
                      onPress={() => void handleSyncNow(conn.provider)}
                      testID={`cal-sync-${conn.provider}`}
                      style={styles.pillButton}
                    />
                    <AppButton
                      label={CALENDAR_MESSAGES.importNow}
                      icon="download"
                      mode="outlined"
                      loading={isBusy}
                      onPress={() => void handleImportProvider(conn.provider)}
                      testID={`cal-import-${conn.provider}`}
                      style={styles.pillButton}
                    />

                    <View style={styles.switchRow}>
                      <View style={styles.switchLabelWrap}>
                        <AppText variant="bodyMedium" style={{ color: theme.colors.onSurface }}>
                          {CALENDAR_MESSAGES.autoSyncLabel}
                        </AppText>
                        {!isPremium ? (
                          <AppText
                            variant="bodySmall"
                            style={{ color: theme.colors.onSurfaceVariant }}
                          >
                            {CALENDAR_MESSAGES.availableInPremium}
                          </AppText>
                        ) : null}
                      </View>
                      <Switch
                        value={conn.autoSync}
                        color={theme.colors.primary}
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
                      style={styles.pillButton}
                    />
                  </>
                )}
              </View>
            </View>
          );
        })}

        <View
          style={[
            styles.configCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: subtleBorderColor,
              borderWidth: theme.custom.borderWidth,
              borderRadius: cardRadius,
            },
          ]}
        >
          <View style={styles.providerHeader}>
            <View
              style={[
                styles.providerIconBadge,
                { backgroundColor: theme.custom.surfaceContainerLow },
              ]}
              accessible={false}
              importantForAccessibility="no-hide-descendants"
            >
              <MaterialCommunityIcons
                name="file-document-outline"
                size={20}
                color={theme.colors.primary}
                accessible={false}
                importantForAccessibility="no"
              />
            </View>
            <View style={styles.providerMeta}>
              <AppText
                variant="titleMedium"
                accessibilityRole="header"
                style={[styles.cardTitle, { color: theme.colors.onSurface }]}
              >
                Archivos iCalendar (.ics)
              </AppText>
              <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                Importa o exporta eventos en formato estándar.
              </AppText>
            </View>
          </View>

          <View style={styles.actionsColumn}>
            <AppButton
              label={CALENDAR_MESSAGES.importIcs}
              icon="file-import-outline"
              loading={busyProvider === 'ics'}
              onPress={() => void handleImportIcs()}
              testID="cal-import-ics"
              style={styles.pillButton}
            />
            <AppButton
              label={CALENDAR_MESSAGES.exportAllIcs}
              icon="file-export-outline"
              mode="outlined"
              disabled={!isPremium}
              loading={busyProvider === 'ics-export'}
              onPress={() => void handleExportAllIcs()}
              testID="cal-export-all-ics"
              style={styles.pillButton}
            />
            {!isPremium ? (
              <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                Exportación masiva: {CALENDAR_MESSAGES.availableInPremium}. Puedes exportar cada
                evento de forma individual desde su detalle.
              </AppText>
            ) : null}
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topAppBarOuter: {
    width: '100%',
    paddingBottom: 10,
  },
  topAppBarInner: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconButton: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    fontWeight: '600',
    flexShrink: 1,
  },
  content: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 16,
  },
  errorWrap: {
    gap: 10,
  },
  configCard: {
    padding: 20,
    gap: 14,
  },
  providerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  providerIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  cardTitle: {
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  connectionBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
  },
  actionsColumn: {
    gap: 10,
  },
  pillButton: {
    width: '100%',
    minHeight: MIN_TOUCH,
    borderRadius: 9999,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: MIN_TOUCH,
    paddingVertical: 4,
  },
  switchLabelWrap: {
    flex: 1,
    marginRight: 12,
  },
});
