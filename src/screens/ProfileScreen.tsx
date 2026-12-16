import React, { useCallback, useContext, useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput as RNTextInput,
  View,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Dialog, Portal, Switch, useTheme } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { useFocusRing } from '../a11y/useFocusRing';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { LiveRegion } from '../components/LiveRegion';
import {
  A11Y_LABELS,
  AUTH_MESSAGES,
  CALENDAR_MESSAGES,
  EVENT_MESSAGES,
  PROFILE_MESSAGES,
} from '../constants/messages';
import { useAuth } from '../context/AuthContext';
import { useEvents } from '../context/EventsContext';
import { usePreferences } from '../context/PreferencesContext';
import { ApiError } from '../services/api';
import { fetchProfile, updateUserName, updateUserPlanDemo } from '../services/auth';
import { isOnline } from '../services/network';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import type { ProfileData, TextScale } from '../types/Preferences';
import type { MainTabsParamList } from '../types/navigation';

const LEAD_TIME_OPTIONS = [
  { minutes: 1440, label: '24 h', testID: 'pref-lead-1440' },
  { minutes: 60, label: '1 h', testID: 'pref-lead-60' },
  { minutes: 15, label: '15 min', testID: 'pref-lead-15' },
] as const;

const PRESET_LEAD_MINUTES = new Set<number>(LEAD_TIME_OPTIONS.map((o) => o.minutes));

function formatCustomLeadLabel(minutes: number): string {
  if (minutes >= 1440 && minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? '1 día' : `${days} días`;
  }
  if (minutes >= 60 && minutes % 60 === 0) {
    return `${minutes / 60} h`;
  }
  return `${minutes} min`;
}

const SCALE_OPTIONS: Array<{ value: TextScale; label: string; testID: string }> = [
  { value: 'normal', label: 'Normal', testID: 'pref-scale-normal' },
  { value: 'grande', label: 'Grande', testID: 'pref-scale-grande' },
  { value: 'muy_grande', label: 'Muy grande', testID: 'pref-scale-muy-grande' },
];

export const ProfileScreen: React.FC = () => {
  const theme = useTheme<AppTheme>();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const navigation = useNavigation<BottomTabNavigationProp<MainTabsParamList>>();
  const { user, logout, setUser } = useAuth();
  const { preferences, updatePreferences, reloadPreferences } = usePreferences();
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
  const createBtnFocus = useFocusRing();
  const createdCounterFocus = useFocusRing();
  const attendedCounterFocus = useFocusRing();
  const logoutBtnFocus = useFocusRing();

  const [logoutDialogVisible, setLogoutDialogVisible] = useState(false);

  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [nombre, setNombre] = useState(user?.nombre ?? '');
  const [customMinutes, setCustomMinutes] = useState('');
  const [silencioDesde, setSilencioDesde] = useState(preferences.silencioDesde ?? '');
  const [silencioHasta, setSilencioHasta] = useState(preferences.silencioHasta ?? '');
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [togglingPlan, setTogglingPlan] = useState(false);
  const [statusState, setStatusState] = useState<{ id: number; text: string } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const statusMessage = statusState?.text ?? null;

  const showStatus = (text: string) => {
    setStatusState({ id: Date.now(), text });
  };

  useEffect(() => {
    if (!statusState) return;
    const timer = setTimeout(() => {
      setStatusState(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [statusState]);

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
      showStatus(PROFILE_MESSAGES.nameSaved);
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
      await reloadPreferences();
      showStatus(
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
    showStatus(PROFILE_MESSAGES.preferencesSaved);
  };

  const currentPlan = profile?.plan ?? user?.plan ?? 'free';
  const isPremium = currentPlan === 'premium';
  const activeLeadTimes = isPremium
    ? preferences.recordatoriosMin
    : preferences.recordatoriosMin.length > 0
      ? [Math.min(...preferences.recordatoriosMin)]
      : [60];

  const handleToggleLeadTime = async (minutes: number) => {
    setErrorMessage(null);
    try {
      if (!isPremium) {
        if (activeLeadTimes.length === 1 && activeLeadTimes[0] === minutes) {
          return;
        }
        await updatePreferences({ recordatoriosMin: [minutes] });
        showStatus(PROFILE_MESSAGES.preferencesSaved);
        return;
      }

      const current = preferences.recordatoriosMin;
      if (current.includes(minutes)) {
        if (current.length === 1) return;
        await updatePreferences({ recordatoriosMin: current.filter((m) => m !== minutes) });
        showStatus(PROFILE_MESSAGES.preferencesSaved);
        return;
      }
      await updatePreferences({ recordatoriosMin: [...current, minutes] });
      showStatus(PROFILE_MESSAGES.preferencesSaved);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : 'No se pudo actualizar la antelación de recordatorios.'
      );
    }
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
      showStatus(PROFILE_MESSAGES.preferencesSaved);
      return;
    }
    if (!hhmm.test(d) || !hhmm.test(h)) {
      setErrorMessage('Ingresa ambas horas en formato HH:mm (por ejemplo 22:00 y 07:00).');
      return;
    }
    await updatePreferences({ silencioDesde: d, silencioHasta: h });
    showStatus(PROFILE_MESSAGES.preferencesSaved);
  };

  const subtleBorderColor = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;
  const cardRadius = theme.custom.altoContraste ? 12 : 24;
  const inputRadius = theme.custom.altoContraste ? 8 : 12;

  const cardSurfaceStyle = {
    backgroundColor: theme.colors.surface,
    borderColor: subtleBorderColor,
    borderWidth: theme.custom.borderWidth,
    borderRadius: cardRadius,
  };

  const webInputStyle =
    Platform.OS === 'web'
      ? ({ outlineStyle: 'none', outlineWidth: 0 } as Record<string, unknown>)
      : undefined;

  const inputStyleFor = (fieldKey: string) => ({
    backgroundColor: theme.colors.surface,
    borderColor: focusedField === fieldKey ? theme.colors.primary : theme.colors.outline,
    borderWidth: focusedField === fieldKey ? 2 : theme.custom.borderWidth,
    borderRadius: inputRadius,
    color: theme.colors.onSurface,
    fontSize: theme.fonts.bodyMedium.fontSize ?? 14,
  });

  const openCreateEvent = () => {
    const parent = navigation.getParent();
    if (parent) {
      parent.navigate('EventForm' as never);
    } else {
      navigation.navigate('EventForm' as never);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Sticky Top App Bar */}
      <View
        style={[
          styles.topAppBarOuter,
          {
            backgroundColor: theme.colors.background,
            borderBottomColor: subtleBorderColor,
            borderBottomWidth: theme.custom.borderWidth,
            paddingTop: 14 + insets.top,
          },
        ]}
      >
        <View style={styles.topAppBarInner}>
          <View style={styles.brandGroup}>
            <View
              style={[
                styles.brandBadge,
                {
                  backgroundColor: theme.colors.primary,
                  borderRadius: theme.custom.altoContraste ? 8 : 12,
                },
              ]}
              accessible={false}
              importantForAccessibility="no-hide-descendants"
            >
              <MaterialCommunityIcons
                name="calendar-check"
                size={20}
                color={theme.colors.onPrimary}
                accessible={false}
                importantForAccessibility="no"
              />
            </View>
            <AppText
              ref={headerRef as never}
              variant="headlineSmall"
              accessibilityRole="header"
              style={[styles.topBarTitle, { color: theme.colors.onSurface }]}
            >
              {PROFILE_MESSAGES.title}
            </AppText>
          </View>

          <Pressable
            onPress={openCreateEvent}
            accessibilityRole="button"
            accessibilityLabel={A11Y_LABELS.newEventFab}
            testID="profile-create-event"
            {...createBtnFocus.focusHandlers}
            style={({ pressed }) => [
              styles.createButton,
              {
                backgroundColor: pressed ? theme.custom.primaryPressed : theme.colors.primary,
              },
              createBtnFocus.focusRingStyle,
            ]}
          >
            <MaterialCommunityIcons
              name="plus"
              size={18}
              color={theme.colors.onPrimary}
              accessible={false}
              importantForAccessibility="no"
            />
            <AppText
              variant="labelMedium"
              style={[styles.createButtonLabel, { color: theme.colors.onPrimary }]}
            >
              {EVENT_MESSAGES.createShortButton}
            </AppText>
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 32 + insets.bottom },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {statusMessage ? <LiveRegion message={statusMessage} visible politeness="polite" /> : null}
        {errorMessage ? (
          <LiveRegion message={errorMessage} visible politeness="assertive" tone="error" />
        ) : null}

        {/* Identity & Stats Card */}
        <View style={[styles.card, cardSurfaceStyle]} accessibilityLabel="Cuenta y estadísticas">
          <View style={styles.identityRow}>
            <View
              style={[
                styles.avatarBadge,
                { backgroundColor: theme.colors.secondaryContainer },
              ]}
              accessible={false}
              importantForAccessibility="no-hide-descendants"
            >
              <MaterialCommunityIcons
                name="account-outline"
                size={24}
                color={theme.colors.onSecondaryContainer}
                accessible={false}
                importantForAccessibility="no"
              />
            </View>
            <View style={styles.identityInfo}>
              <AppText
                variant="titleMedium"
                numberOfLines={1}
                style={[styles.identityEmail, { color: theme.colors.onSurface }]}
              >
                {user?.email ?? ''}
              </AppText>
              <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                Cuenta de organizador
              </AppText>
            </View>
          </View>

          {/* Name Field */}
          <View
            style={[
              styles.sectionDivider,
              {
                borderTopColor: subtleBorderColor,
                borderTopWidth: theme.custom.borderWidth,
              },
            ]}
          >
            <View style={styles.fieldGroup}>
              <AppText
                variant="labelMedium"
                style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
              >
                {PROFILE_MESSAGES.editNameLabel}
              </AppText>
              <RNTextInput
                value={nombre}
                onChangeText={setNombre}
                placeholder={PROFILE_MESSAGES.editNameLabel}
                placeholderTextColor={theme.custom.placeholderColor}
                accessibilityLabel={PROFILE_MESSAGES.editNameLabel}
                onFocus={() => setFocusedField('name')}
                onBlur={() => setFocusedField(null)}
                testID="profile-name-input"
                allowFontScaling
                style={[styles.textInput, inputStyleFor('name'), webInputStyle]}
              />
            </View>

            <AppButton
              label={PROFILE_MESSAGES.saveName}
              loading={savingName}
              onPress={() => {
                void handleSaveName();
              }}
              testID="profile-save-name"
              style={styles.pillButton}
            />
          </View>

          {/* Stats Grid */}
          <View
            style={[
              styles.statsGrid,
              {
                borderTopColor: subtleBorderColor,
                borderTopWidth: theme.custom.borderWidth,
              },
            ]}
          >
            <Pressable
              onPress={() => navigation.navigate('MisEventos', { filterAmbito: 'mios' })}
              accessibilityRole="button"
              accessibilityLabel={`${PROFILE_MESSAGES.createdCountLabel}: ${profile?.resumen.eventosCreados ?? 0}`}
              testID="profile-created-counter"
              {...createdCounterFocus.focusHandlers}
              style={({ pressed }) => [
                styles.counterBox,
                {
                  backgroundColor: pressed
                    ? theme.custom.surfaceContainer
                    : theme.custom.surfaceContainerLow,
                  borderColor: theme.custom.altoContraste ? theme.colors.outline : 'transparent',
                  borderWidth: theme.custom.altoContraste ? 2 : 0,
                  borderRadius: theme.custom.altoContraste ? 10 : 16,
                },
                createdCounterFocus.focusRingStyle,
              ]}
            >
              <AppText
                variant="headlineSmall"
                style={[styles.statNumber, { color: theme.colors.onSurface }]}
              >
                {profile?.resumen.eventosCreados ?? 0}
              </AppText>
              <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                {PROFILE_MESSAGES.createdCountLabel}
              </AppText>
            </Pressable>

            <Pressable
              onPress={() => navigation.navigate('MisEventos', { filterAmbito: 'asistire' })}
              accessibilityRole="button"
              accessibilityLabel={`${PROFILE_MESSAGES.attendedCountLabel}: ${profile?.resumen.eventosAsistidos ?? 0}`}
              testID="profile-attended-counter"
              {...attendedCounterFocus.focusHandlers}
              style={({ pressed }) => [
                styles.counterBox,
                {
                  backgroundColor: pressed
                    ? theme.custom.surfaceContainer
                    : theme.custom.surfaceContainerLow,
                  borderColor: theme.custom.altoContraste ? theme.colors.outline : 'transparent',
                  borderWidth: theme.custom.altoContraste ? 2 : 0,
                  borderRadius: theme.custom.altoContraste ? 10 : 16,
                },
                attendedCounterFocus.focusRingStyle,
              ]}
            >
              <AppText
                variant="headlineSmall"
                style={[styles.statNumber, { color: theme.colors.onSurface }]}
              >
                {profile?.resumen.eventosAsistidos ?? 0}
              </AppText>
              <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                {PROFILE_MESSAGES.attendedCountLabel}
              </AppText>
            </Pressable>
          </View>
        </View>

        {/* Tu plan Card */}
        <View style={[styles.card, cardSurfaceStyle]} accessibilityLabel={PROFILE_MESSAGES.planSection}>
          <View style={styles.planHeaderRow}>
            <AppText
              variant="titleMedium"
              accessibilityRole="header"
              style={[styles.cardTitle, { color: theme.colors.onSurface }]}
            >
              {PROFILE_MESSAGES.planSection}
            </AppText>
            <View
              style={[
                styles.planBadgePill,
                {
                  backgroundColor:
                    currentPlan === 'premium'
                      ? theme.colors.secondaryContainer
                      : theme.custom.surfaceContainerHigh,
                },
              ]}
            >
              <AppText
                variant="labelMedium"
                testID="profile-plan-badge"
                style={[
                  styles.planBadgeText,
                  {
                    color:
                      currentPlan === 'premium'
                        ? theme.colors.onSecondaryContainer
                        : theme.colors.onSurfaceVariant,
                  },
                ]}
              >
                {currentPlan === 'premium' ? 'Plan Premium' : 'Plan Gratuito'}
              </AppText>
            </View>
          </View>

          <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
            {currentPlan === 'premium'
              ? 'Recordatorios ilimitados por evento, Google y Outlook con sincronización automática, exportación masiva .ics y hasta 10 recomendaciones.'
              : '1 recordatorio por evento, 1 calendario con sincronización manual, exportación individual .ics y hasta 3 recomendaciones.'}
          </AppText>

          {profile?.capacidades.cambioPlanDemo ? (
            <View
              style={[
                styles.demoPlanPill,
                {
                  backgroundColor: theme.colors.secondaryContainer,
                  borderRadius: theme.custom.altoContraste ? 12 : 9999,
                },
              ]}
            >
              <View style={styles.demoPlanLeft}>
                <MaterialCommunityIcons
                  name="crown-outline"
                  size={18}
                  color={theme.colors.onSecondaryContainer}
                  accessible={false}
                  importantForAccessibility="no"
                />
                <AppText
                  variant="labelMedium"
                  style={[styles.demoPlanLabel, { color: theme.colors.onSecondaryContainer }]}
                >
                  {PROFILE_MESSAGES.demoPremiumToggle}
                </AppText>
              </View>
              <Switch
                value={currentPlan === 'premium'}
                disabled={togglingPlan}
                color={theme.colors.primary}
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
        </View>

        {/* Preferencias de notificación Card */}
        <View
          style={[styles.card, cardSurfaceStyle]}
          accessibilityLabel={PROFILE_MESSAGES.notificationsSection}
        >
          <AppText
            variant="titleMedium"
            accessibilityRole="header"
            style={[styles.cardTitle, { color: theme.colors.onSurface }]}
          >
            {PROFILE_MESSAGES.notificationsSection}
          </AppText>

          <View style={styles.switchesGroup}>
            <View style={styles.switchRow}>
              <AppText variant="bodyMedium" style={[styles.switchLabel, { color: theme.colors.onSurface }]}>
                Notificaciones push activadas
              </AppText>
              <Switch
                value={preferences.pushActivado}
                color={theme.colors.primary}
                onValueChange={async (val) => {
                  await updatePreferences({ pushActivado: val });
                  showStatus(PROFILE_MESSAGES.preferencesSaved);
                }}
                accessibilityRole="switch"
                accessibilityLabel="Activar notificaciones push"
                accessibilityState={{ checked: preferences.pushActivado }}
                testID="pref-push-enabled"
              />
            </View>

            <View style={styles.switchRow}>
              <AppText variant="bodyMedium" style={[styles.switchLabel, { color: theme.colors.onSurface }]}>
                Canal de recordatorios de eventos
              </AppText>
              <Switch
                value={preferences.canalRecordatorios}
                color={theme.colors.primary}
                onValueChange={async (val) => {
                  await updatePreferences({ canalRecordatorios: val });
                  showStatus(PROFILE_MESSAGES.preferencesSaved);
                }}
                accessibilityRole="switch"
                accessibilityLabel="Activar canal de recordatorios"
                accessibilityState={{ checked: preferences.canalRecordatorios }}
                testID="pref-channel-reminders"
              />
            </View>

            <View style={styles.switchRow}>
              <AppText variant="bodyMedium" style={[styles.switchLabel, { color: theme.colors.onSurface }]}>
                Canal de cambios de estado y horario
              </AppText>
              <Switch
                value={preferences.canalCambiosEstado}
                color={theme.colors.primary}
                onValueChange={async (val) => {
                  await updatePreferences({ canalCambiosEstado: val });
                  showStatus(PROFILE_MESSAGES.preferencesSaved);
                }}
                accessibilityRole="switch"
                accessibilityLabel="Activar canal de cambios de estado"
                accessibilityState={{ checked: preferences.canalCambiosEstado }}
                testID="pref-channel-status"
              />
            </View>
          </View>

          {/* Reminder Lead Times */}
          <View
            style={[
              styles.sectionDivider,
              {
                borderTopColor: subtleBorderColor,
                borderTopWidth: theme.custom.borderWidth,
              },
            ]}
          >
            <AppText
              variant="labelMedium"
              style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
            >
              Antelación de recordatorios ({currentPlan === 'premium' ? 'sin límite' : '1 en plan gratuito'})
            </AppText>
            {currentPlan === 'free' ? (
              <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                Múltiples recordatorios simultáneos: {CALENDAR_MESSAGES.availableInPremium}.
              </AppText>
            ) : null}

            <View style={styles.chipsWrap}>
              {LEAD_TIME_OPTIONS.map((opt) => {
                const selected = activeLeadTimes.includes(opt.minutes);
                return (
                  <Pressable
                    key={opt.minutes}
                    onPress={() => void handleToggleLeadTime(opt.minutes)}
                    accessibilityRole={isPremium ? 'button' : 'radio'}
                    accessibilityLabel={opt.label}
                    accessibilityState={{ selected }}
                    testID={opt.testID}
                    style={({ pressed }) => [
                      styles.leadChip,
                      {
                        backgroundColor: selected
                          ? theme.colors.secondaryContainer
                          : pressed
                            ? theme.custom.surfaceContainer
                            : theme.custom.surfaceContainerLow,
                        borderColor: selected ? theme.colors.primary : subtleBorderColor,
                        borderWidth: selected
                          ? theme.custom.altoContraste
                            ? 2
                            : 0
                          : theme.custom.borderWidth,
                      },
                    ]}
                  >
                    <AppText
                      variant="labelMedium"
                      style={[
                        styles.leadChipLabel,
                        {
                          color: selected
                            ? theme.colors.onSecondaryContainer
                            : theme.colors.onSurface,
                        },
                      ]}
                    >
                      {opt.label}
                    </AppText>
                  </Pressable>
                );
              })}
              {activeLeadTimes
                .filter((m) => !PRESET_LEAD_MINUTES.has(m))
                .map((minutes) => {
                  const label = formatCustomLeadLabel(minutes);
                  return (
                    <Pressable
                      key={`custom-${minutes}`}
                      onPress={() => void handleToggleLeadTime(minutes)}
                      accessibilityRole={isPremium ? 'button' : 'radio'}
                      accessibilityLabel={
                        isPremium
                          ? `Quitar antelación de ${label}`
                          : `Antelación seleccionada de ${label}`
                      }
                      accessibilityState={{ selected: true }}
                      testID={`pref-lead-custom-${minutes}`}
                      style={({ pressed }) => [
                        styles.leadChip,
                        {
                          backgroundColor: pressed
                            ? theme.custom.surfaceContainer
                            : theme.colors.secondaryContainer,
                          borderColor: theme.colors.primary,
                          borderWidth: theme.custom.altoContraste ? 2 : 0,
                        },
                      ]}
                    >
                      <AppText
                        variant="labelMedium"
                        style={[
                          styles.leadChipLabel,
                          { color: theme.colors.onSecondaryContainer },
                        ]}
                      >
                        {label}
                      </AppText>
                    </Pressable>
                  );
                })}
            </View>

            <View style={styles.fieldGroup}>
              <AppText
                variant="labelMedium"
                style={[styles.fieldLabel, { color: theme.colors.onSurfaceVariant }]}
              >
                Antelación personalizada (5 a 10080 min)
              </AppText>
              <RNTextInput
                value={customMinutes}
                onChangeText={setCustomMinutes}
                placeholder="Antelación personalizada (5 a 10080 min)"
                placeholderTextColor={theme.custom.placeholderColor}
                accessibilityLabel="Antelación personalizada en minutos"
                keyboardType="number-pad"
                onFocus={() => setFocusedField('customMin')}
                onBlur={() => setFocusedField(null)}
                testID="pref-custom-minutes"
                allowFontScaling
                style={[styles.textInput, inputStyleFor('customMin'), webInputStyle]}
              />
            </View>

            <Pressable
              onPress={() => void handleAddCustomLeadTime()}
              accessibilityRole="button"
              accessibilityLabel="Aplicar antelación personalizada"
              testID="pref-add-custom-minutes"
              style={({ pressed }) => [
                styles.secondaryPillButton,
                {
                  backgroundColor: pressed ? theme.custom.surfaceContainerLow : theme.colors.surface,
                  borderColor: subtleBorderColor,
                  borderWidth: theme.custom.borderWidth,
                },
              ]}
            >
              <AppText
                variant="labelMedium"
                style={[styles.secondaryPillText, { color: theme.colors.onSurface }]}
              >
                Aplicar antelación personalizada
              </AppText>
            </Pressable>
          </View>

          {/* Quiet Hours */}
          <View
            style={[
              styles.sectionDivider,
              {
                borderTopColor: subtleBorderColor,
                borderTopWidth: theme.custom.borderWidth,
              },
            ]}
          >
            <AppText
              variant="labelMedium"
              style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
            >
              Horario de silencio (opcional, HH:mm)
            </AppText>

            <View style={styles.quietGrid}>
              <View style={styles.quietCol}>
                <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  Silencio desde
                </AppText>
                <RNTextInput
                  value={silencioDesde}
                  onChangeText={setSilencioDesde}
                  placeholder="ej. 22:00"
                  placeholderTextColor={theme.custom.placeholderColor}
                  accessibilityLabel="Hora de inicio del horario de silencio"
                  onFocus={() => setFocusedField('quietFrom')}
                  onBlur={() => setFocusedField(null)}
                  testID="pref-quiet-from"
                  allowFontScaling
                  style={[styles.quietInput, inputStyleFor('quietFrom'), webInputStyle]}
                />
              </View>
              <View style={styles.quietCol}>
                <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  Silencio hasta
                </AppText>
                <RNTextInput
                  value={silencioHasta}
                  onChangeText={setSilencioHasta}
                  placeholder="ej. 07:00"
                  placeholderTextColor={theme.custom.placeholderColor}
                  accessibilityLabel="Hora de término del horario de silencio"
                  onFocus={() => setFocusedField('quietTo')}
                  onBlur={() => setFocusedField(null)}
                  testID="pref-quiet-to"
                  allowFontScaling
                  style={[styles.quietInput, inputStyleFor('quietTo'), webInputStyle]}
                />
              </View>
            </View>

            <Pressable
              onPress={() => void handleSaveQuietHours()}
              accessibilityRole="button"
              accessibilityLabel="Guardar horario de silencio"
              testID="pref-save-quiet"
              style={({ pressed }) => [
                styles.secondaryPillButton,
                {
                  backgroundColor: pressed ? theme.custom.surfaceContainerLow : theme.colors.surface,
                  borderColor: subtleBorderColor,
                  borderWidth: theme.custom.borderWidth,
                },
              ]}
            >
              <AppText
                variant="labelMedium"
                style={[styles.secondaryPillText, { color: theme.colors.onSurface }]}
              >
                Guardar horario de silencio
              </AppText>
            </Pressable>
          </View>
        </View>

        {/* Accesibilidad Card */}
        <View
          style={[styles.card, cardSurfaceStyle]}
          accessibilityLabel={PROFILE_MESSAGES.accessibilitySection}
        >
          <AppText
            variant="titleMedium"
            accessibilityRole="header"
            style={[styles.cardTitle, { color: theme.colors.onSurface }]}
          >
            {PROFILE_MESSAGES.accessibilitySection}
          </AppText>

          <View style={styles.switchRow}>
            <AppText variant="bodyMedium" style={[styles.switchLabel, { color: theme.colors.onSurface }]}>
              Tema de alto contraste
            </AppText>
            <Switch
              value={preferences.altoContraste}
              color={theme.colors.primary}
              onValueChange={async (val) => {
                await updatePreferences({ altoContraste: val });
                showStatus(PROFILE_MESSAGES.preferencesSaved);
              }}
              accessibilityRole="switch"
              accessibilityLabel="Activar tema de alto contraste"
              accessibilityState={{ checked: preferences.altoContraste }}
              testID="pref-high-contrast"
            />
          </View>

          {/* Text Scale 3-Column Segmented Control */}
          <View
            style={[
              styles.sectionDivider,
              {
                borderTopColor: subtleBorderColor,
                borderTopWidth: theme.custom.borderWidth,
              },
            ]}
          >
            <AppText
              variant="labelMedium"
              style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
            >
              Tamaño del texto
            </AppText>
            <View
              style={[
                styles.segmentedControl,
                {
                  backgroundColor: theme.custom.surfaceContainerLow,
                  borderColor: subtleBorderColor,
                  borderWidth: theme.custom.borderWidth,
                },
              ]}
            >
              {SCALE_OPTIONS.map((opt) => {
                const selected = preferences.escalaTexto === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => void handleScaleChange(opt.value)}
                    accessibilityRole="button"
                    accessibilityLabel={opt.label}
                    accessibilityState={{ selected }}
                    testID={opt.testID}
                    style={({ pressed }) => [
                      styles.segmentOption,
                      {
                        backgroundColor: selected
                          ? theme.colors.primary
                          : pressed
                            ? theme.custom.surfaceContainer
                            : 'transparent',
                      },
                    ]}
                  >
                    <AppText
                      variant="labelMedium"
                      numberOfLines={1}
                      style={[
                        styles.segmentOptionLabel,
                        {
                          color: selected ? theme.colors.onPrimary : theme.colors.onSurfaceVariant,
                        },
                      ]}
                    >
                      {opt.label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View
            style={[
              styles.switchRowDivider,
              {
                borderTopColor: subtleBorderColor,
                borderTopWidth: theme.custom.borderWidth,
              },
            ]}
          >
            <AppText variant="bodyMedium" style={[styles.switchLabel, { color: theme.colors.onSurface }]}>
              Reducir movimiento
            </AppText>
            <Switch
              value={preferences.reducirMovimiento}
              color={theme.colors.primary}
              onValueChange={async (val) => {
                await updatePreferences({ reducirMovimiento: val });
                showStatus(PROFILE_MESSAGES.preferencesSaved);
              }}
              accessibilityRole="switch"
              accessibilityLabel="Reducir animaciones y movimiento"
              accessibilityState={{ checked: preferences.reducirMovimiento }}
              testID="pref-reduce-motion"
            />
          </View>

          <View
            style={[
              styles.switchRowDivider,
              {
                borderTopColor: subtleBorderColor,
                borderTopWidth: theme.custom.borderWidth,
              },
            ]}
          >
            <AppText variant="bodyMedium" style={[styles.switchLabel, { color: theme.colors.onSurface }]}>
              Atajos de teclado
            </AppText>
            <Switch
              value={preferences.atajosTeclado}
              color={theme.colors.primary}
              onValueChange={async (val) => {
                await updatePreferences({ atajosTeclado: val });
                showStatus(PROFILE_MESSAGES.preferencesSaved);
              }}
              accessibilityRole="switch"
              accessibilityLabel="Habilitar atajos de teclado"
              accessibilityState={{ checked: preferences.atajosTeclado }}
              testID="pref-keyboard-shortcuts"
            />
          </View>
        </View>

        {/* Sign Out Destructive Tonal Pill */}
        <Pressable
          onPress={() => {
            if (!online && pendingCount > 0) {
              setLogoutDialogVisible(true);
            } else {
              void logout();
            }
          }}
          accessibilityRole="button"
          accessibilityLabel={AUTH_MESSAGES.logoutButton}
          testID="profile-logout"
          {...logoutBtnFocus.focusHandlers}
          style={({ pressed }) => [
            styles.logoutPillButton,
            {
              backgroundColor: theme.colors.errorContainer,
              borderColor: theme.custom.altoContraste ? theme.colors.error : 'transparent',
              borderWidth: theme.custom.altoContraste ? 2 : 0,
              opacity: pressed ? 0.88 : 1,
            },
            logoutBtnFocus.focusRingStyle,
          ]}
        >
          <MaterialCommunityIcons
            name="logout"
            size={20}
            color={theme.colors.onErrorContainer}
            accessible={false}
            importantForAccessibility="no"
          />
          <AppText
            variant="labelLarge"
            style={[styles.logoutPillText, { color: theme.colors.onErrorContainer }]}
          >
            {AUTH_MESSAGES.logoutButton}
          </AppText>
        </Pressable>
      </ScrollView>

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
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topAppBarOuter: {
    width: '100%',
    paddingBottom: 14,
  },
  topAppBarInner: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  brandBadge: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    fontWeight: '600',
    letterSpacing: -0.15,
  },
  createButton: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 16,
    borderRadius: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  createButtonLabel: {
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  content: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 16,
  },
  card: {
    padding: 20,
    gap: 14,
  },
  cardTitle: {
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatarBadge: {
    width: 48,
    height: 48,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  identityEmail: {
    fontWeight: '600',
  },
  sectionDivider: {
    paddingTop: 14,
    gap: 10,
  },
  fieldGroup: {
    gap: 4,
  },
  fieldLabel: {
    fontWeight: '600',
  },
  textInput: {
    width: '100%',
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  pillButton: {
    width: '100%',
    minHeight: MIN_TOUCH,
    borderRadius: 9999,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 14,
  },
  counterBox: {
    flex: 1,
    minHeight: MIN_TOUCH,
    padding: 16,
    gap: 4,
  },
  statNumber: {
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  planHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  planBadgePill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 9999,
  },
  planBadgeText: {
    fontWeight: '600',
  },
  demoPlanPill: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 14,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  demoPlanLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  demoPlanLabel: {
    flex: 1,
    fontWeight: '600',
  },
  switchesGroup: {
    gap: 4,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: MIN_TOUCH,
    paddingVertical: 4,
    gap: 12,
  },
  switchRowDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: MIN_TOUCH,
    paddingTop: 12,
    gap: 12,
  },
  switchLabel: {
    flex: 1,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  leadChip: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 16,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leadChipLabel: {
    fontWeight: '600',
  },
  secondaryPillButton: {
    width: '100%',
    minHeight: MIN_TOUCH,
    paddingHorizontal: 16,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryPillText: {
    fontWeight: '600',
  },
  quietGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  quietCol: {
    flex: 1,
    gap: 4,
  },
  quietInput: {
    width: '100%',
    minHeight: MIN_TOUCH,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontVariant: ['tabular-nums'],
  },
  segmentedControl: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 9999,
    padding: 4,
    gap: 4,
  },
  segmentOption: {
    flex: 1,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 8,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentOptionLabel: {
    fontWeight: '600',
    textAlign: 'center',
  },
  logoutPillButton: {
    width: '100%',
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  logoutPillText: {
    fontWeight: '600',
  },
});
