import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Card, Dialog, Portal, Switch, TextInput, useTheme } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { AccessibleChip } from '../components/AccessibleChip';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { LiveRegion } from '../components/LiveRegion';
import { AUTH_MESSAGES, CALENDAR_MESSAGES, PROFILE_MESSAGES } from '../constants/messages';
import { useAuth } from '../context/AuthContext';
import { useEvents } from '../context/EventsContext';
import { usePreferences } from '../context/PreferencesContext';
import { ApiError } from '../services/api';
import { fetchProfile, updateUserName, updateUserPlanDemo } from '../services/auth';
import { isOnline } from '../services/network';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import type { ProfileData, TextScale } from '../types/Preferences';
import type { MainTabsParamList } from '../types/navigation';

export const ProfileScreen: React.FC = () => {
  const theme = useTheme<AppTheme>();
  const navigation = useNavigation<BottomTabNavigationProp<MainTabsParamList>>();
  const { user, logout, setUser } = useAuth();
  const { preferences, updatePreferences } = usePreferences();
  let pendingCount = 0;
  let online = isOnline();
  try {
    const evCtx = useEvents();
    pendingCount = evCtx.pendingCount;
    online = evCtx.online;
  } catch {
    // Permite renderizar ProfileScreen en pruebas unitarias aisladas sin EventsProvider
  }
  const headerRef = useFocusOnMount();
  const [logoutDialogVisible, setLogoutDialogVisible] = useState(false);

  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [nombre, setNombre] = useState(user?.nombre ?? '');
  const [customMinutes, setCustomMinutes] = useState('');
  const [silencioDesde, setSilencioDesde] = useState(preferences.silencioDesde ?? '');
  const [silencioHasta, setSilencioHasta] = useState(preferences.silencioHasta ?? '');
  const [savingName, setSavingName] = useState(false);
  const [togglingPlan, setTogglingPlan] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setSilencioDesde(preferences.silencioDesde ?? '');
    setSilencioHasta(preferences.silencioHasta ?? '');
  }, [preferences.silencioDesde, preferences.silencioHasta]);

  const loadProfile = useCallback(async () => {
    if (!user || !isOnline()) return;
    try {
      const data = await fetchProfile();
      setProfile(data);
      setNombre(data.user.nombre);
    } catch {
      // Si no hay conexión se muestran los datos locales
    }
  }, [user]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleSaveName = async () => {
    setErrorMessage(null);
    const trimmed = nombre.trim();
    if (!trimmed) {
      setErrorMessage(AUTH_MESSAGES.nameRequired);
      return;
    }
    setSavingName(true);
    try {
      const updated = await updateUserName(trimmed);
      await setUser(updated);
      setStatusMessage(PROFILE_MESSAGES.nameSaved);
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : 'No se pudo actualizar tu nombre.');
    } finally {
      setSavingName(false);
    }
  };

  const handleToggleDemoPlan = async (enablePremium: boolean) => {
    setErrorMessage(null);
    setTogglingPlan(true);
    try {
      const nextPlan = enablePremium ? 'premium' : 'free';
      const updated = await updateUserPlanDemo(nextPlan);
      await setUser(updated);
      await loadProfile();
      setStatusMessage(
        nextPlan === 'premium'
          ? 'Plan premium activado en modo demostración.'
          : 'Cambiaste al plan gratuito.'
      );
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : 'No se pudo cambiar el plan.');
    } finally {
      setTogglingPlan(false);
    }
  };

  const handleScaleChange = async (scale: TextScale) => {
    await updatePreferences({ escalaTexto: scale });
    setStatusMessage(PROFILE_MESSAGES.preferencesSaved);
  };

  const currentPlan = profile?.plan ?? user?.plan ?? 'free';
  const maxReminders = currentPlan === 'premium' ? 4 : 1;

  const handleToggleLeadTime = async (minutes: number) => {
    setErrorMessage(null);
    const current = preferences.recordatoriosMin;
    if (current.includes(minutes)) {
      if (current.length === 1) return;
      await updatePreferences({ recordatoriosMin: current.filter((m) => m !== minutes) });
      setStatusMessage(PROFILE_MESSAGES.preferencesSaved);
      return;
    }
    if (maxReminders === 1) {
      await updatePreferences({ recordatoriosMin: [minutes] });
      setStatusMessage(PROFILE_MESSAGES.preferencesSaved);
      return;
    }
    if (current.length >= 4) {
      setErrorMessage('Puedes elegir un máximo de 4 antelaciones.');
      return;
    }
    await updatePreferences({ recordatoriosMin: [...current, minutes] });
    setStatusMessage(PROFILE_MESSAGES.preferencesSaved);
  };

  const handleAddCustomLeadTime = async () => {
    setErrorMessage(null);
    const val = Number(customMinutes.trim());
    if (!Number.isInteger(val) || val < 5 || val > 10080) {
      setErrorMessage('La antelación personalizada debe ser un entero entre 5 y 10080 minutos.');
      return;
    }
    setCustomMinutes('');
    await handleToggleLeadTime(val);
  };

  const handleSaveQuietHours = async () => {
    setErrorMessage(null);
    const d = silencioDesde.trim();
    const h = silencioHasta.trim();
    const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!d && !h) {
      await updatePreferences({ silencioDesde: null, silencioHasta: null });
      setStatusMessage(PROFILE_MESSAGES.preferencesSaved);
      return;
    }
    if (!hhmm.test(d) || !hhmm.test(h)) {
      setErrorMessage('Ingresa ambas horas en formato HH:mm (por ejemplo 22:00 y 07:00).');
      return;
    }
    await updatePreferences({ silencioDesde: d, silencioHasta: h });
    setStatusMessage(PROFILE_MESSAGES.preferencesSaved);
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
        {PROFILE_MESSAGES.title}
      </AppText>

      {statusMessage ? <LiveRegion message={statusMessage} visible politeness="polite" /> : null}
      {errorMessage ? (
        <LiveRegion message={errorMessage} visible politeness="assertive" tone="error" />
      ) : null}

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
          <AppText variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
            {user?.email ?? ''}
          </AppText>

          <TextInput
            label={PROFILE_MESSAGES.editNameLabel}
            accessibilityLabel={PROFILE_MESSAGES.editNameLabel}
            value={nombre}
            onChangeText={setNombre}
            mode="outlined"
            testID="profile-name-input"
            style={styles.input}
          />
          <AppButton
            label={PROFILE_MESSAGES.saveName}
            mode="outlined"
            loading={savingName}
            onPress={() => {
              void handleSaveName();
            }}
            testID="profile-save-name"
          />

          <View style={styles.countersRow}>
            <Pressable
              onPress={() => navigation.navigate('MisEventos', { filterAmbito: 'mios' })}
              accessibilityRole="button"
              accessibilityLabel={`${PROFILE_MESSAGES.createdCountLabel}: ${profile?.resumen.eventosCreados ?? 0}`}
              testID="profile-created-counter"
              style={[
                styles.counterBox,
                {
                  backgroundColor: theme.colors.primaryContainer,
                  borderRadius: theme.roundness,
                },
              ]}
            >
              <AppText variant="headlineSmall" style={{ color: theme.colors.onPrimaryContainer }}>
                {profile?.resumen.eventosCreados ?? 0}
              </AppText>
              <AppText variant="labelMedium" style={{ color: theme.colors.onPrimaryContainer }}>
                {PROFILE_MESSAGES.createdCountLabel}
              </AppText>
            </Pressable>

            <Pressable
              onPress={() => navigation.navigate('MisEventos', { filterAmbito: 'asistire' })}
              accessibilityRole="button"
              accessibilityLabel={`${PROFILE_MESSAGES.attendedCountLabel}: ${profile?.resumen.eventosAsistidos ?? 0}`}
              testID="profile-attended-counter"
              style={[
                styles.counterBox,
                {
                  backgroundColor: theme.colors.secondaryContainer,
                  borderRadius: theme.roundness,
                },
              ]}
            >
              <AppText
                variant="headlineSmall"
                style={{ color: theme.colors.onSecondaryContainer }}
              >
                {profile?.resumen.eventosAsistidos ?? 0}
              </AppText>
              <AppText variant="labelMedium" style={{ color: theme.colors.onSecondaryContainer }}>
                {PROFILE_MESSAGES.attendedCountLabel}
              </AppText>
            </Pressable>
          </View>
        </Card.Content>
      </Card>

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
            {PROFILE_MESSAGES.planSection}
          </AppText>
          <AppText
            variant="titleLarge"
            testID="profile-plan-badge"
            style={{ color: theme.colors.primary }}
          >
            {currentPlan === 'premium' ? 'Plan Premium' : 'Plan Gratuito'}
          </AppText>
          <AppText variant="bodySmall" style={[styles.planBenefits, { color: theme.colors.onSurfaceVariant }]}>
            {currentPlan === 'premium'
              ? 'Hasta 4 recordatorios por evento, Google y Outlook con sincronización automática, exportación masiva .ics y hasta 10 recomendaciones.'
              : '1 recordatorio por evento, 1 calendario con sincronización manual, exportación individual .ics y hasta 3 recomendaciones.'}
          </AppText>

          {profile?.capacidades.cambioPlanDemo ? (
            <View style={styles.switchRow}>
              <AppText variant="bodyMedium" style={styles.switchLabel}>
                {PROFILE_MESSAGES.demoPremiumToggle}
              </AppText>
              <Switch
                value={currentPlan === 'premium'}
                disabled={togglingPlan}
                onValueChange={(val) => {
                  void handleToggleDemoPlan(val);
                }}
                accessibilityRole="switch"
                accessibilityLabel={PROFILE_MESSAGES.demoPremiumToggle}
                accessibilityState={{ checked: currentPlan === 'premium' }}
                testID="profile-demo-plan-switch"
              />
            </View>
          ) : null}
        </Card.Content>
      </Card>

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
            {PROFILE_MESSAGES.notificationsSection}
          </AppText>

          <View style={styles.switchRow}>
            <AppText variant="bodyMedium" style={styles.switchLabel}>
              Notificaciones push activadas
            </AppText>
            <Switch
              value={preferences.pushActivado}
              onValueChange={async (val) => {
                await updatePreferences({ pushActivado: val });
                setStatusMessage(PROFILE_MESSAGES.preferencesSaved);
              }}
              accessibilityRole="switch"
              accessibilityLabel="Activar notificaciones push"
              accessibilityState={{ checked: preferences.pushActivado }}
              testID="pref-push-enabled"
            />
          </View>

          <View style={styles.switchRow}>
            <AppText variant="bodyMedium" style={styles.switchLabel}>
              Canal de recordatorios de eventos
            </AppText>
            <Switch
              value={preferences.canalRecordatorios}
              onValueChange={async (val) => {
                await updatePreferences({ canalRecordatorios: val });
                setStatusMessage(PROFILE_MESSAGES.preferencesSaved);
              }}
              accessibilityRole="switch"
              accessibilityLabel="Activar canal de recordatorios"
              accessibilityState={{ checked: preferences.canalRecordatorios }}
              testID="pref-channel-reminders"
            />
          </View>

          <View style={styles.switchRow}>
            <AppText variant="bodyMedium" style={styles.switchLabel}>
              Canal de cambios de estado y horario
            </AppText>
            <Switch
              value={preferences.canalCambiosEstado}
              onValueChange={async (val) => {
                await updatePreferences({ canalCambiosEstado: val });
                setStatusMessage(PROFILE_MESSAGES.preferencesSaved);
              }}
              accessibilityRole="switch"
              accessibilityLabel="Activar canal de cambios de estado"
              accessibilityState={{ checked: preferences.canalCambiosEstado }}
              testID="pref-channel-status"
            />
          </View>

          <AppText variant="labelLarge" style={styles.scaleLabel}>
            Antelación de recordatorios ({currentPlan === 'premium' ? 'hasta 4' : '1 en plan gratuito'})
          </AppText>
          {currentPlan === 'free' ? (
            <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 6 }}>
              Múltiples recordatorios simultáneos: {CALENDAR_MESSAGES.availableInPremium}.
            </AppText>
          ) : null}
          <View style={styles.chipsRow}>
            <AccessibleChip
              label="24 h"
              selected={preferences.recordatoriosMin.includes(1440)}
              onPress={() => void handleToggleLeadTime(1440)}
              testID="pref-lead-1440"
            />
            <AccessibleChip
              label="1 h"
              selected={preferences.recordatoriosMin.includes(60)}
              onPress={() => void handleToggleLeadTime(60)}
              testID="pref-lead-60"
            />
            <AccessibleChip
              label="15 min"
              selected={preferences.recordatoriosMin.includes(15)}
              onPress={() => void handleToggleLeadTime(15)}
              testID="pref-lead-15"
            />
          </View>

          <TextInput
            label="Antelación personalizada (5 a 10080 min)"
            accessibilityLabel="Antelación personalizada en minutos"
            value={customMinutes}
            onChangeText={setCustomMinutes}
            keyboardType="number-pad"
            mode="outlined"
            testID="pref-custom-minutes"
            style={styles.input}
          />
          <AppButton
            label="Aplicar antelación personalizada"
            mode="outlined"
            onPress={() => void handleAddCustomLeadTime()}
            testID="pref-add-custom-minutes"
          />

          <AppText variant="labelLarge" style={styles.scaleLabel}>
            Horario de silencio (opcional, HH:mm)
          </AppText>
          <TextInput
            label="Silencio desde (ej. 22:00)"
            accessibilityLabel="Hora de inicio del horario de silencio"
            value={silencioDesde}
            onChangeText={setSilencioDesde}
            mode="outlined"
            testID="pref-quiet-from"
            style={styles.input}
          />
          <TextInput
            label="Silencio hasta (ej. 07:00)"
            accessibilityLabel="Hora de término del horario de silencio"
            value={silencioHasta}
            onChangeText={setSilencioHasta}
            mode="outlined"
            testID="pref-quiet-to"
            style={styles.input}
          />
          <AppButton
            label="Guardar horario de silencio"
            mode="outlined"
            onPress={() => void handleSaveQuietHours()}
            testID="pref-save-quiet"
          />
        </Card.Content>
      </Card>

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
            {PROFILE_MESSAGES.accessibilitySection}
          </AppText>

          <View style={styles.switchRow}>
            <AppText variant="bodyMedium" style={styles.switchLabel}>
              Tema de alto contraste
            </AppText>
            <Switch
              value={preferences.altoContraste}
              onValueChange={async (val) => {
                await updatePreferences({ altoContraste: val });
                setStatusMessage(PROFILE_MESSAGES.preferencesSaved);
              }}
              accessibilityRole="switch"
              accessibilityLabel="Activar tema de alto contraste"
              accessibilityState={{ checked: preferences.altoContraste }}
              testID="pref-high-contrast"
            />
          </View>

          <AppText variant="labelLarge" style={styles.scaleLabel}>
            Tamaño del texto
          </AppText>
          <View style={styles.chipsRow}>
            <AccessibleChip
              label="Normal"
              selected={preferences.escalaTexto === 'normal'}
              onPress={() => void handleScaleChange('normal')}
              testID="pref-scale-normal"
            />
            <AccessibleChip
              label="Grande"
              selected={preferences.escalaTexto === 'grande'}
              onPress={() => void handleScaleChange('grande')}
              testID="pref-scale-grande"
            />
            <AccessibleChip
              label="Muy grande"
              selected={preferences.escalaTexto === 'muy_grande'}
              onPress={() => void handleScaleChange('muy_grande')}
              testID="pref-scale-muy-grande"
            />
          </View>

          <View style={styles.switchRow}>
            <AppText variant="bodyMedium" style={styles.switchLabel}>
              Reducir movimiento
            </AppText>
            <Switch
              value={preferences.reducirMovimiento}
              onValueChange={async (val) => {
                await updatePreferences({ reducirMovimiento: val });
                setStatusMessage(PROFILE_MESSAGES.preferencesSaved);
              }}
              accessibilityRole="switch"
              accessibilityLabel="Reducir animaciones y movimiento"
              accessibilityState={{ checked: preferences.reducirMovimiento }}
              testID="pref-reduce-motion"
            />
          </View>

          <View style={styles.switchRow}>
            <AppText variant="bodyMedium" style={styles.switchLabel}>
              Atajos de teclado
            </AppText>
            <Switch
              value={preferences.atajosTeclado}
              onValueChange={async (val) => {
                await updatePreferences({ atajosTeclado: val });
                setStatusMessage(PROFILE_MESSAGES.preferencesSaved);
              }}
              accessibilityRole="switch"
              accessibilityLabel="Habilitar atajos de teclado"
              accessibilityState={{ checked: preferences.atajosTeclado }}
              testID="pref-keyboard-shortcuts"
            />
          </View>
        </Card.Content>
      </Card>

      <AppButton
        label={AUTH_MESSAGES.logoutButton}
        mode="outlined"
        danger
        onPress={() => {
          if (!online && pendingCount > 0) {
            setLogoutDialogVisible(true);
          } else {
            void logout();
          }
        }}
        testID="profile-logout"
        style={styles.logoutButton}
      />

      <Portal>
        <Dialog visible={logoutDialogVisible} onDismiss={() => setLogoutDialogVisible(false)}>
          <View accessibilityViewIsModal>
            <Dialog.Title>{AUTH_MESSAGES.pendingLogoutTitle}</Dialog.Title>
            <Dialog.Content>
              <AppText variant="bodyMedium">{AUTH_MESSAGES.pendingLogoutBody}</AppText>
            </Dialog.Content>
            <Dialog.Actions>
              <AppButton
                label={AUTH_MESSAGES.cancel}
                mode="text"
                onPress={() => setLogoutDialogVisible(false)}
              />
              <AppButton
                label={AUTH_MESSAGES.confirmLogout}
                danger
                onPress={() => {
                  setLogoutDialogVisible(false);
                  void logout();
                }}
              />
            </Dialog.Actions>
          </View>
        </Dialog>
      </Portal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  header: { marginBottom: 12 },
  card: { marginBottom: 14 },
  input: { marginTop: 10, marginBottom: 10 },
  sectionTitle: { marginBottom: 8 },
  planBenefits: { marginTop: 6, marginBottom: 10 },
  countersRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  counterBox: {
    flex: 1,
    minHeight: MIN_TOUCH,
    padding: 12,
    alignItems: 'center',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: MIN_TOUCH,
    paddingVertical: 6,
  },
  switchLabel: { flex: 1, marginRight: 12 },
  scaleLabel: { marginTop: 8, marginBottom: 6 },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  logoutButton: { marginTop: 6 },
});
