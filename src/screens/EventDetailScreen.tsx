import React, { useContext, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Dialog, Portal, useTheme } from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { useFocusRing } from '../a11y/useFocusRing';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { AuthTertiaryButton } from '../components/AuthTertiaryButton';
import { EmptyState } from '../components/EmptyState';
import { LiveRegion } from '../components/LiveRegion';
import { RsvpSelector } from '../components/RsvpSelector';
import { ShareSheet } from '../components/ShareSheet';
import { SimilarEvents } from '../components/SimilarEvents';
import { StatusChip } from '../components/StatusChip';
import {
  A11Y_LABELS,
  AUTH_MESSAGES,
  CALENDAR_MESSAGES,
  EVENT_MESSAGES,
  SHARE_MESSAGES,
} from '../constants/messages';
import { useAuth } from '../context/AuthContext';
import { useEvents } from '../context/EventsContext';
import { usePreferences } from '../context/PreferencesContext';
import { ApiError } from '../services/api';
import { exportSingleEventIcs } from '../services/calendars';
import { formatDateTimeCL } from '../services/dates';
import { fetchAttendeesApi, fetchEventByIdApi } from '../services/eventsApi';
import { mapLinks } from '../services/geo';
import { isOnline } from '../services/network';
import {
  fetchEventRemindersApi,
  updateEventRemindersApi,
} from '../services/notifications';
import { rescheduleLocalReminders } from '../services/reminders';
import { fromRemoteEvent } from '../services/storage';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import {
  AttendanceStatus,
  AttendeeItem,
  EventStatus,
  EventVisibility,
  getAllowedTransitions,
  getTimeTransitionBlockReason,
  isFinalEventStatus,
  LocalEvent,
} from '../types/Event';
import type { AppStackParamList } from '../types/navigation';

type Props = NativeStackScreenProps<AppStackParamList, 'EventDetail'>;

const REMINDER_OPTIONS = [
  { minutes: 1440, label: '24 h', testID: 'detail-rem-1440' },
  { minutes: 60, label: '1 h', testID: 'detail-rem-60' },
  { minutes: 15, label: '15 min', testID: 'detail-rem-15' },
] as const;

export const EventDetailScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme<AppTheme>();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const { user } = useAuth();
  const { preferences } = usePreferences();
  const {
    events,
    exploreEvents,
    getEventById,
    updateEvent,
    changeStatus,
    deleteEvent,
    setAttendance,
  } = useEvents();
  const headerRef = useFocusOnMount();
  const backFocus = useFocusRing();
  const shareTopFocus = useFocusRing();
  const mapBtnFocus = useFocusRing();
  const shareBtnFocus = useFocusRing();
  const icsBtnFocus = useFocusRing();
  const deleteBtnFocus = useFocusRing();

  const cachedEvent = getEventById(route.params.eventId);
  const [fallbackEvent, setFallbackEvent] = useState<LocalEvent | null>(null);
  const event = cachedEvent ?? fallbackEvent;

  const [attendees, setAttendees] = useState<AttendeeItem[]>([]);
  const [eventReminders, setEventReminders] = useState<number[]>(preferences.recordatoriosMin);
  const [statusDialogOpen, setStatusDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isOwner = Boolean(user && event && event.ownerId === user.id);

  useEffect(() => {
    if (!cachedEvent && route.params.remoteId && isOnline()) {
      fetchEventByIdApi(route.params.remoteId)
        .then((remote) => setFallbackEvent(fromRemoteEvent(remote, route.params.eventId)))
        .catch(() => {});
    }
  }, [cachedEvent, route.params.eventId, route.params.remoteId]);

  useEffect(() => {
    if (isOwner && event?.remoteId && isOnline()) {
      fetchAttendeesApi(event.remoteId)
        .then(setAttendees)
        .catch(() => {});
    }
  }, [isOwner, event?.remoteId, event?.asistentesConfirmados]);

  useEffect(() => {
    if (event?.remoteId && isOnline()) {
      fetchEventRemindersApi(event.remoteId)
        .then((res) => setEventReminders(res.minutos))
        .catch(() => {});
    }
  }, [event?.remoteId]);

  const subtleBorderColor = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;
  const cardRadius = theme.custom.altoContraste ? 12 : 24;
  const monoFont = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

  const topBar = (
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
        <View style={styles.topBarLeft}>
          <Pressable
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Volver a Mis eventos"
            testID="detail-back-button"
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
            variant="titleLarge"
            numberOfLines={1}
            style={[styles.topBarTitle, { color: theme.colors.onSurface }]}
          >
            {EVENT_MESSAGES.detailTitle}
          </AppText>
        </View>

        {event ? (
          <Pressable
            onPress={() => setShareSheetOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={A11Y_LABELS.shareEvent}
            testID="detail-topbar-share"
            {...shareTopFocus.focusHandlers}
            style={({ pressed }) => [
              styles.iconButton,
              {
                backgroundColor: pressed ? theme.custom.surfaceContainer : 'transparent',
              },
              shareTopFocus.focusRingStyle,
            ]}
          >
            <MaterialCommunityIcons
              name="share-variant-outline"
              size={20}
              color={theme.colors.onSurfaceVariant}
              accessible={false}
              importantForAccessibility="no"
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );

  if (!event) {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        {topBar}
        <View style={styles.notFoundWrap}>
          <EmptyState
            icon="calendar-remove-outline"
            title="Evento no encontrado"
            description="Es posible que este evento haya sido eliminado o no esté disponible."
            actionLabel="Volver"
            onAction={() => navigation.goBack()}
          />
        </View>
      </View>
    );
  }

  const allowedTransitions = getAllowedTransitions(event.estado);
  const isFinal = isFinalEventStatus(event.estado);
  const canRsvp = event.estado === 'publicado' || event.estado === 'en_curso';

  const handleStatusChange = async (nextStatus: EventStatus) => {
    setStatusDialogOpen(false);
    if (nextStatus === event.estado) return;
    if (
      event.estado === 'publicado' &&
      nextStatus === 'borrador' &&
      event.asistentesConfirmados > 0
    ) {
      setErrorMessage('No se puede volver a borrador porque ya hay asistentes confirmados.');
      return;
    }
    const timeBlockReason = getTimeTransitionBlockReason(nextStatus, event.startsAt);
    if (timeBlockReason) {
      setErrorMessage(timeBlockReason);
      return;
    }
    setErrorMessage(null);
    try {
      const updated = await changeStatus(event.id, nextStatus);
      if (updated) {
        setFallbackEvent(updated);
      }
      setMessage(EVENT_MESSAGES.statusChanged(EVENT_MESSAGES.statusLabels[nextStatus]));
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudo cambiar el estado del evento.'
      );
    }
  };

  const handleVisibilityChange = async (nextVisibility: EventVisibility) => {
    if (nextVisibility === event.visibilidad || isFinal) return;
    setErrorMessage(null);
    try {
      const updated = await updateEvent(event.id, { visibilidad: nextVisibility });
      if (updated) {
        setFallbackEvent(updated);
      }
      setMessage(
        nextVisibility === 'publico'
          ? 'La visibilidad ahora es «Público»'
          : 'La visibilidad ahora es «Privado»'
      );
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudo cambiar la visibilidad del evento.'
      );
    }
  };

  const handleRsvp = async (next: AttendanceStatus | null) => {
    setErrorMessage(null);
    try {
      await setAttendance(event.id, next);
      setMessage(
        next === 'asistire'
          ? EVENT_MESSAGES.rsvpConfirmed
          : next === 'quizas'
            ? EVENT_MESSAGES.rsvpMaybe
            : next === 'no_asistire'
              ? EVENT_MESSAGES.rsvpDeclined
              : EVENT_MESSAGES.rsvpRemoved
      );
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudo actualizar tu asistencia.'
      );
    }
  };

  const handleDelete = async () => {
    setDeleteDialogOpen(false);
    setErrorMessage(null);
    try {
      await deleteEvent(event.id);
      navigation.goBack();
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : 'No se pudo eliminar el evento.');
    }
  };

  const handleToggleEventReminder = async (minutos: number) => {
    if (!user) return;
    setErrorMessage(null);
    const isPremium = user.plan === 'premium';
    let next: number[];
    if (eventReminders.includes(minutos)) {
      if (eventReminders.length === 1) return;
      next = eventReminders.filter((m) => m !== minutos);
    } else if (!isPremium) {
      next = [minutos];
    } else {
      next = [...eventReminders, minutos];
    }

    try {
      if (event.remoteId && isOnline()) {
        const res = await updateEventRemindersApi(event.remoteId, next);
        next = res.minutos;
      }
      setEventReminders(next);
      await rescheduleLocalReminders({
        events,
        preferences,
        plan: user.plan,
        perEventMinutes: { [event.id]: next },
      });
      setMessage('Recordatorios del evento actualizados.');
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudieron actualizar los recordatorios.'
      );
    }
  };

  const cardSurfaceStyle = {
    backgroundColor: theme.colors.surface,
    borderColor: subtleBorderColor,
    borderWidth: theme.custom.borderWidth,
    borderRadius: cardRadius,
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {topBar}

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 32 + insets.bottom },
        ]}
      >
        {message ? <LiveRegion message={message} visible politeness="polite" /> : null}
        {errorMessage ? (
          <LiveRegion message={errorMessage} visible politeness="assertive" tone="error" />
        ) : null}

        {/* Event Hero / Summary Card */}
        <View style={[styles.card, cardSurfaceStyle]} accessibilityLabel="Resumen del evento">
          <View style={styles.heroMetaRow}>
            <StatusChip estado={event.estado} testID="detail-status-chip" />
            <AppText
              variant="labelMedium"
              style={[styles.heroMetaLabel, { color: theme.colors.onSurfaceVariant }]}
            >
              {event.visibilidad === 'publico' ? 'Público' : 'Privado'} ·{' '}
              {EVENT_MESSAGES.categoryLabels[event.categoria]}
            </AppText>
          </View>

          <AppText
            ref={headerRef as never}
            variant="headlineSmall"
            accessibilityRole="header"
            testID="detail-title"
            style={[styles.heroTitle, { color: theme.colors.onSurface }]}
          >
            {event.titulo}
          </AppText>

          <View
            style={[
              styles.dividerBlock,
              {
                borderTopColor: subtleBorderColor,
                borderTopWidth: theme.custom.borderWidth,
              },
            ]}
          >
            <View style={styles.scheduleGrid}>
              <View style={styles.scheduleCol}>
                <AppText
                  variant="labelMedium"
                  style={[styles.fieldLabel, { color: theme.colors.onSurfaceVariant }]}
                >
                  Inicio
                </AppText>
                <AppText
                  variant="bodyMedium"
                  style={[styles.tabularText, { color: theme.colors.onSurface }]}
                >
                  {formatDateTimeCL(event.startsAt, event.zonaHoraria)}
                </AppText>
              </View>

              <View style={styles.scheduleCol}>
                <AppText
                  variant="labelMedium"
                  style={[styles.fieldLabel, { color: theme.colors.onSurfaceVariant }]}
                >
                  Término
                </AppText>
                <AppText
                  variant="bodyMedium"
                  style={[styles.tabularText, { color: theme.colors.onSurface }]}
                >
                  {formatDateTimeCL(event.endsAt, event.zonaHoraria)}
                </AppText>
              </View>
            </View>

            <View
              style={[
                styles.locationBlock,
                {
                  borderTopColor: subtleBorderColor,
                  borderTopWidth: theme.custom.borderWidth,
                },
              ]}
            >
              <AppText
                variant="labelMedium"
                style={[styles.fieldLabel, { color: theme.colors.onSurfaceVariant }]}
              >
                Lugar
              </AppText>
              <AppText variant="bodyMedium" style={{ color: theme.colors.onSurface }}>
                {event.lugar ?? EVENT_MESSAGES.noLocation}
              </AppText>

              {event.latitude !== null && event.longitude !== null ? (
                <>
                  <AppText
                    variant="bodySmall"
                    style={{ color: theme.colors.onSurfaceVariant, fontFamily: monoFont }}
                  >
                    Coordenadas: {event.latitude.toFixed(4)}, {event.longitude.toFixed(4)}
                  </AppText>
                  <View style={styles.mapActionWrap}>
                    <Pressable
                      onPress={() => {
                        const links = mapLinks(event.latitude!, event.longitude!, event.lugar);
                        void Linking.openURL(links.osmUrl);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={SHARE_MESSAGES.openMap}
                      testID="detail-open-map"
                      {...mapBtnFocus.focusHandlers}
                      style={({ pressed }) => [
                        styles.mapPillButton,
                        {
                          backgroundColor: pressed
                            ? theme.custom.surfaceContainer
                            : theme.custom.surfaceContainerLow,
                          borderColor: subtleBorderColor,
                          borderWidth: theme.custom.borderWidth,
                        },
                        mapBtnFocus.focusRingStyle,
                      ]}
                    >
                      <MaterialCommunityIcons
                        name="map-outline"
                        size={16}
                        color={theme.colors.primary}
                        accessible={false}
                        importantForAccessibility="no"
                      />
                      <AppText
                        variant="labelMedium"
                        style={[styles.mapPillText, { color: theme.colors.primary }]}
                      >
                        {SHARE_MESSAGES.openMap}
                      </AppText>
                    </Pressable>
                  </View>
                </>
              ) : null}
            </View>
          </View>
        </View>

        {/* Description & Tags Card */}
        {event.descripcion || event.etiquetas.length > 0 ? (
          <View
            style={[styles.card, cardSurfaceStyle]}
            accessibilityLabel="Descripción y etiquetas"
          >
            {event.descripcion ? (
              <View style={styles.subBlock}>
                <AppText
                  variant="titleMedium"
                  style={[styles.cardTitle, { color: theme.colors.onSurface }]}
                >
                  Descripción
                </AppText>
                <AppText variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                  {event.descripcion}
                </AppText>
              </View>
            ) : null}

            {event.etiquetas.length > 0 ? (
              <View style={styles.subBlock}>
                <AppText
                  variant="labelMedium"
                  style={[styles.fieldLabel, { color: theme.colors.onSurfaceVariant }]}
                >
                  Etiquetas
                </AppText>
                <View style={styles.tagsWrap}>
                  {event.etiquetas.map((tag) => (
                    <View
                      key={tag}
                      style={[
                        styles.tagPill,
                        {
                          backgroundColor: theme.custom.surfaceContainerLow,
                          borderColor: subtleBorderColor,
                          borderWidth: theme.custom.borderWidth,
                        },
                      ]}
                    >
                      <AppText
                        variant="labelMedium"
                        style={[styles.tagText, { color: theme.colors.onSurface }]}
                      >
                        #{tag}
                      </AppText>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Estado y visibilidad (Owner) */}
        {isOwner && !isFinal ? (
          <View
            style={[styles.card, cardSurfaceStyle]}
            accessibilityLabel="Estado y visibilidad"
          >
            {event.estado === 'borrador' || event.estado === 'publicado' ? (
              <View style={styles.controlGroup}>
                <AppText
                  variant="labelMedium"
                  style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
                >
                  Estado del evento
                </AppText>
                <View
                  style={[
                    styles.segmentedTrack,
                    {
                      backgroundColor: theme.custom.surfaceContainerLow,
                      borderColor: subtleBorderColor,
                      borderWidth: theme.custom.borderWidth,
                    },
                  ]}
                >
                  {(['borrador', 'publicado'] as const).map((st) => {
                    const selected = event.estado === st;
                    const label = EVENT_MESSAGES.statusLabels[st];
                    return (
                      <Pressable
                        key={st}
                        onPress={() => {
                          void handleStatusChange(st);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Estado ${label}`}
                        accessibilityState={{ selected }}
                        testID={`detail-status-${st}`}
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
                          style={[
                            styles.segmentLabel,
                            {
                              color: selected
                                ? theme.colors.onPrimary
                                : theme.colors.onSurfaceVariant,
                            },
                          ]}
                        >
                          {label}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
                <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  {event.estado === 'publicado'
                    ? 'El evento está publicado con recordatorios y confirmaciones activas.'
                    : 'En borrador solo tú puedes verlo y no envía recordatorios. Puedes publicarlo cuando quieras.'}
                </AppText>
              </View>
            ) : event.estado === 'suspendido' ? (
              <View style={styles.controlGroup}>
                <AppText
                  variant="labelMedium"
                  style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
                >
                  Estado del evento
                </AppText>
                <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  Este evento está suspendido. Sigue visible para los asistentes, pero no acepta
                  nuevas confirmaciones ni envía recordatorios.
                </AppText>
                <AppButton
                  label={A11Y_LABELS.resumeEvent}
                  icon="play-circle-outline"
                  onPress={() => {
                    void handleStatusChange('publicado');
                  }}
                  testID="detail-resume-button"
                  style={styles.pillActionButton}
                />
              </View>
            ) : null}

            <View style={styles.controlGroup}>
              <AppText
                variant="labelMedium"
                style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
              >
                Visibilidad
              </AppText>
              <View
                style={[
                  styles.segmentedTrack,
                  {
                    backgroundColor: theme.custom.surfaceContainerLow,
                    borderColor: subtleBorderColor,
                    borderWidth: theme.custom.borderWidth,
                  },
                ]}
              >
                {(
                  [
                    { value: 'privado', label: 'Privado' },
                    { value: 'publico', label: 'Público' },
                  ] as const
                ).map((opt) => {
                  const selected = event.visibilidad === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => {
                        void handleVisibilityChange(opt.value);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Visibilidad ${opt.label}`}
                      accessibilityState={{ selected }}
                      testID={`detail-vis-${opt.value}`}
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
                        style={[
                          styles.segmentLabel,
                          {
                            color: selected
                              ? theme.colors.onPrimary
                              : theme.colors.onSurfaceVariant,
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
          </View>
        ) : null}

        {/* Confirmed Attendees & Quick Actions */}
        <View style={[styles.card, cardSurfaceStyle]} accessibilityLabel="Asistentes y acciones">
          <View style={styles.attendeeCountHeader}>
            <AppText
              variant="titleMedium"
              style={[styles.cardTitle, { color: theme.colors.onSurface }]}
            >
              Asistentes confirmados
            </AppText>
            <AppText
              variant="titleMedium"
              testID="detail-confirmed-count"
              style={[styles.confirmedCount, { color: theme.colors.primary }]}
            >
              {event.cupo
                ? `${event.asistentesConfirmados} de ${event.cupo}`
                : `${event.asistentesConfirmados}`}
            </AppText>
          </View>

          <View style={styles.quickActions}>
            <Pressable
              onPress={() => setShareSheetOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={A11Y_LABELS.shareEvent}
              testID="detail-share-button"
              {...shareBtnFocus.focusHandlers}
              style={({ pressed }) => [
                styles.secondaryPillButton,
                {
                  backgroundColor: pressed
                    ? theme.custom.surfaceContainerLow
                    : theme.colors.surface,
                  borderColor: subtleBorderColor,
                  borderWidth: theme.custom.borderWidth,
                },
                shareBtnFocus.focusRingStyle,
              ]}
            >
              <MaterialCommunityIcons
                name="share-variant-outline"
                size={18}
                color={theme.colors.primary}
                accessible={false}
                importantForAccessibility="no"
              />
              <AppText
                variant="labelLarge"
                style={[styles.secondaryPillText, { color: theme.colors.onSurface }]}
              >
                {A11Y_LABELS.shareEvent}
              </AppText>
            </Pressable>

            {event.remoteId ? (
              <Pressable
                onPress={async () => {
                  setErrorMessage(null);
                  try {
                    await exportSingleEventIcs(event.remoteId!);
                    setMessage('Archivo .ics exportado.');
                  } catch (err) {
                    setErrorMessage(
                      err instanceof ApiError
                        ? err.message
                        : 'No se pudo exportar el archivo .ics.'
                    );
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel="Agregar a mi calendario (.ics)"
                testID="detail-export-ics-button"
                {...icsBtnFocus.focusHandlers}
                style={({ pressed }) => [
                  styles.secondaryPillButton,
                  {
                    backgroundColor: pressed
                      ? theme.custom.surfaceContainerLow
                      : theme.colors.surface,
                    borderColor: subtleBorderColor,
                    borderWidth: theme.custom.borderWidth,
                  },
                  icsBtnFocus.focusRingStyle,
                ]}
              >
                <MaterialCommunityIcons
                  name="calendar-export"
                  size={18}
                  color={theme.colors.primary}
                  accessible={false}
                  importantForAccessibility="no"
                />
                <AppText
                  variant="labelLarge"
                  style={[styles.secondaryPillText, { color: theme.colors.onSurface }]}
                >
                  Agregar a mi calendario (.ics)
                </AppText>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Tu asistencia */}
        <View style={[styles.card, cardSurfaceStyle]} accessibilityLabel="Tu asistencia">
          <AppText
            variant="titleMedium"
            accessibilityRole="header"
            style={[styles.cardTitle, { color: theme.colors.onSurface }]}
          >
            Tu asistencia
          </AppText>
          {!canRsvp ? (
            <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              {event.estado === 'suspendido'
                ? EVENT_MESSAGES.suspendedRsvpNotice
                : 'La confirmación de asistencia solo está disponible en eventos publicados o en curso.'}
            </AppText>
          ) : null}
          <View style={styles.rsvpWrap}>
            <RsvpSelector
              value={event.miAsistencia}
              disabled={!canRsvp}
              onSelect={(next) => {
                void handleRsvp(next);
              }}
            />
          </View>
        </View>

        {/* Recordatorios de este evento */}
        <View
          style={[styles.card, cardSurfaceStyle]}
          accessibilityLabel="Recordatorios de este evento"
        >
          <AppText
            variant="titleMedium"
            accessibilityRole="header"
            style={[styles.cardTitle, { color: theme.colors.onSurface }]}
          >
            Recordatorios de este evento
          </AppText>
          {user?.plan !== 'premium' ? (
            <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              Plan gratuito: 1 recordatorio por evento. Múltiples antelaciones:{' '}
              {CALENDAR_MESSAGES.availableInPremium}.
            </AppText>
          ) : null}
          <View style={styles.remindersRow}>
            {REMINDER_OPTIONS.map((opt) => {
              const activeReminders =
                user?.plan === 'premium'
                  ? eventReminders
                  : eventReminders.length > 0
                    ? [Math.min(...eventReminders)]
                    : [60];
              const selected = activeReminders.includes(opt.minutes);
              return (
                <Pressable
                  key={opt.minutes}
                  onPress={() => {
                    void handleToggleEventReminder(opt.minutes);
                  }}
                  accessibilityRole={user?.plan === 'premium' ? 'button' : 'radio'}
                  accessibilityLabel={`Recordatorio ${opt.label}`}
                  accessibilityState={{ selected }}
                  testID={opt.testID}
                  style={({ pressed }) => [
                    styles.reminderChip,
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
                  <MaterialCommunityIcons
                    name={selected ? 'bell-ring-outline' : 'bell-outline'}
                    size={16}
                    color={
                      selected
                        ? theme.colors.onSecondaryContainer
                        : theme.colors.onSurfaceVariant
                    }
                    accessible={false}
                    importantForAccessibility="no"
                  />
                  <AppText
                    variant="labelMedium"
                    style={[
                      styles.reminderLabel,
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
          </View>
        </View>

        {/* Gestión del evento (Owner) */}
        {isOwner ? (
          <View style={[styles.card, cardSurfaceStyle]} accessibilityLabel="Gestión del evento">
            <AppText
              variant="titleMedium"
              accessibilityRole="header"
              style={[styles.cardTitle, { color: theme.colors.onSurface }]}
            >
              Gestión del evento
            </AppText>

            {isFinal ? (
              <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                {EVENT_MESSAGES.readOnlyFinal}
              </AppText>
            ) : null}

            <View style={styles.managementActions}>
              {allowedTransitions.length > 0 ? (
                <AppButton
                  label={A11Y_LABELS.changeStatus}
                  icon="swap-horizontal"
                  mode="outlined"
                  accessibilityHint={A11Y_LABELS.changeStatusHint}
                  onPress={() => setStatusDialogOpen(true)}
                  testID="detail-status-button"
                  style={styles.pillActionButton}
                />
              ) : null}

              {!isFinal ? (
                <AppButton
                  label={A11Y_LABELS.editEvent}
                  icon="pencil-outline"
                  mode="outlined"
                  onPress={() => navigation.navigate('EventForm', { eventId: event.id })}
                  testID="detail-edit-button"
                  style={styles.pillActionButton}
                />
              ) : null}

              <Pressable
                onPress={() => setDeleteDialogOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={A11Y_LABELS.deleteEvent}
                testID="detail-delete-button"
                {...deleteBtnFocus.focusHandlers}
                style={({ pressed }) => [
                  styles.dangerTonalButton,
                  {
                    backgroundColor: theme.colors.errorContainer,
                    borderColor: theme.custom.altoContraste ? theme.colors.error : 'transparent',
                    borderWidth: theme.custom.altoContraste ? 2 : 0,
                    opacity: pressed ? 0.88 : 1,
                  },
                  deleteBtnFocus.focusRingStyle,
                ]}
              >
                <MaterialCommunityIcons
                  name="trash-can-outline"
                  size={18}
                  color={theme.colors.onErrorContainer}
                  accessible={false}
                  importantForAccessibility="no"
                />
                <AppText
                  variant="labelLarge"
                  style={[styles.dangerTonalText, { color: theme.colors.onErrorContainer }]}
                >
                  {A11Y_LABELS.deleteEvent}
                </AppText>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Lista de asistentes (Owner) */}
        {isOwner ? (
          <View style={[styles.card, cardSurfaceStyle]} accessibilityLabel="Lista de asistentes">
            <AppText
              variant="titleMedium"
              accessibilityRole="header"
              style={[styles.cardTitle, { color: theme.colors.onSurface }]}
            >
              Lista de asistentes ({attendees.length})
            </AppText>

            {attendees.length === 0 ? (
              <View
                style={[
                  styles.emptyAttendeesBox,
                  {
                    backgroundColor: theme.custom.surfaceContainerLow,
                    borderRadius: theme.custom.altoContraste ? 10 : 16,
                  },
                ]}
              >
                <MaterialCommunityIcons
                  name="account-group-outline"
                  size={20}
                  color={theme.colors.onSurfaceVariant}
                  accessible={false}
                  importantForAccessibility="no"
                />
                <AppText
                  variant="bodySmall"
                  style={[styles.emptyAttendeesText, { color: theme.colors.onSurfaceVariant }]}
                >
                  Aún no hay respuestas registradas para este evento.
                </AppText>
              </View>
            ) : (
              <View style={styles.attendeesList}>
                {attendees.map((att) => (
                  <View
                    key={att.userId}
                    style={[
                      styles.attendeeRow,
                      {
                        borderBottomColor: subtleBorderColor,
                        borderBottomWidth: theme.custom.borderWidth,
                      },
                    ]}
                  >
                    <AppText variant="bodyMedium" style={{ color: theme.colors.onSurface }}>
                      {att.nombre}
                    </AppText>
                    <AppText
                      variant="labelMedium"
                      style={[styles.attendeeStatus, { color: theme.colors.primary }]}
                    >
                      {EVENT_MESSAGES.rsvpLabels[att.estado]}
                    </AppText>
                  </View>
                ))}
              </View>
            )}
          </View>
        ) : null}

        {/* Eventos similares */}
        <SimilarEvents
          event={event}
          localPool={[...events, ...exploreEvents]}
          plan={user?.plan ?? 'free'}
          onSelectEvent={(item) => {
            const targetId =
              item.evento.localId ?? (item.evento.id ? `remote-${item.evento.id}` : null);
            if (targetId) {
              navigation.push('EventDetail', {
                eventId: targetId,
                remoteId: item.evento.id ?? undefined,
              });
            }
          }}
        />
      </ScrollView>

      <ShareSheet
        visible={shareSheetOpen}
        event={event}
        onDismiss={() => setShareSheetOpen(false)}
      />

      <Portal>
        <Dialog
          visible={statusDialogOpen}
          onDismiss={() => setStatusDialogOpen(false)}
          style={[
            styles.statusDialog,
            {
              backgroundColor: theme.colors.surface,
              borderColor: subtleBorderColor,
              borderWidth: theme.custom.borderWidth,
              borderRadius: cardRadius,
            },
          ]}
        >
          <View accessibilityViewIsModal style={styles.statusDialogInner}>
            <AppText
              variant="titleLarge"
              accessibilityRole="header"
              style={[styles.statusDialogTitle, { color: theme.colors.onSurface }]}
            >
              {A11Y_LABELS.changeStatus}
            </AppText>

            <View style={styles.statusDialogOptions}>
              {allowedTransitions.map((st) => {
                const timeReason = getTimeTransitionBlockReason(st, event.startsAt);
                const attendeesReason =
                  event.estado === 'publicado' &&
                  st === 'borrador' &&
                  event.asistentesConfirmados > 0
                    ? 'No se puede volver a borrador porque ya hay asistentes confirmados.'
                    : null;
                const blockReason = timeReason ?? attendeesReason;
                const disabled = Boolean(blockReason);
                const isDestructive = st === 'cancelado';
                const label = `Cambiar a ${EVENT_MESSAGES.statusLabels[st]}`;
                return (
                  <View key={st} style={styles.transitionOptionWrap}>
                    <Pressable
                      disabled={disabled}
                      onPress={() => {
                        void handleStatusChange(st);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      accessibilityState={{ disabled }}
                      testID={`transition-to-${st}`}
                      style={({ pressed }) => [
                        styles.statusOptionButton,
                        {
                          backgroundColor: disabled
                            ? theme.colors.surfaceDisabled
                            : pressed
                              ? isDestructive
                                ? theme.colors.errorContainer
                                : theme.custom.surfaceContainer
                              : theme.custom.surfaceContainerLow,
                          borderColor: subtleBorderColor,
                          borderWidth: theme.custom.borderWidth,
                          opacity: disabled ? 0.65 : 1,
                        },
                      ]}
                    >
                      <AppText
                        variant="labelLarge"
                        style={[
                          styles.statusOptionLabel,
                          {
                            color: disabled
                              ? theme.colors.onSurfaceDisabled
                              : isDestructive
                                ? theme.colors.error
                                : theme.colors.onSurface,
                          },
                        ]}
                      >
                        {label}
                      </AppText>
                    </Pressable>
                    {blockReason ? (
                      <AppText
                        variant="bodySmall"
                        testID={`transition-reason-${st}`}
                        style={{ color: theme.colors.onSurfaceVariant }}
                      >
                        {blockReason}
                      </AppText>
                    ) : null}
                  </View>
                );
              })}
            </View>

            <View style={styles.statusDialogFooter}>
              <AuthTertiaryButton
                label={AUTH_MESSAGES.cancel}
                variant="labelLarge"
                onPress={() => setStatusDialogOpen(false)}
                testID="status-dialog-cancel"
              />
            </View>
          </View>
        </Dialog>

        <Dialog visible={deleteDialogOpen} onDismiss={() => setDeleteDialogOpen(false)}>
          <View accessibilityViewIsModal>
            <Dialog.Title>{EVENT_MESSAGES.deleteConfirmTitle}</Dialog.Title>
            <Dialog.Content>
              <AppText variant="bodyMedium">{EVENT_MESSAGES.deleteConfirmBody}</AppText>
            </Dialog.Content>
            <Dialog.Actions>
              <AppButton
                label={AUTH_MESSAGES.cancel}
                mode="text"
                onPress={() => setDeleteDialogOpen(false)}
              />
              <AppButton
                label={EVENT_MESSAGES.deleteConfirmAction}
                danger
                testID="confirm-delete-button"
                onPress={() => {
                  void handleDelete();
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
    paddingBottom: 10,
  },
  topAppBarInner: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  topBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  topBarTitle: {
    fontWeight: '600',
    flexShrink: 1,
  },
  iconButton: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notFoundWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    maxWidth: 540,
    width: '100%',
    alignSelf: 'center',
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
  heroMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  heroMetaLabel: {
    fontWeight: '600',
  },
  heroTitle: {
    fontWeight: '600',
    letterSpacing: -0.15,
  },
  controlGroup: {
    gap: 6,
  },
  segmentedTrack: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 9999,
    gap: 4,
  },
  segmentOption: {
    flex: 1,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 14,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentLabel: {
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  dividerBlock: {
    paddingTop: 12,
    gap: 12,
  },
  scheduleGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  scheduleCol: {
    flex: 1,
    gap: 4,
  },
  fieldLabel: {
    fontWeight: '600',
  },
  tabularText: {
    fontVariant: ['tabular-nums'],
  },
  locationBlock: {
    paddingTop: 12,
    gap: 4,
  },
  mapActionWrap: {
    paddingTop: 6,
    alignItems: 'flex-start',
  },
  mapPillButton: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 16,
    borderRadius: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  mapPillText: {
    fontWeight: '600',
  },
  subBlock: {
    gap: 6,
  },
  cardTitle: {
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tagPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 9999,
  },
  tagText: {
    fontWeight: '600',
  },
  attendeeCountHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  confirmedCount: {
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  quickActions: {
    gap: 8,
  },
  secondaryPillButton: {
    width: '100%',
    minHeight: MIN_TOUCH,
    paddingHorizontal: 16,
    borderRadius: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryPillText: {
    fontWeight: '600',
  },
  rsvpWrap: {
    paddingTop: 4,
  },
  remindersRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  reminderChip: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 16,
    borderRadius: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  reminderLabel: {
    fontWeight: '600',
  },
  managementActions: {
    gap: 10,
    paddingTop: 4,
  },
  transitionOptionWrap: {
    gap: 4,
  },
  pillActionButton: {
    width: '100%',
    minHeight: MIN_TOUCH,
    borderRadius: 9999,
  },
  dangerTonalButton: {
    width: '100%',
    minHeight: MIN_TOUCH,
    paddingHorizontal: 16,
    borderRadius: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  dangerTonalText: {
    fontWeight: '600',
  },
  emptyAttendeesBox: {
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  emptyAttendeesText: {
    flex: 1,
  },
  attendeesList: {
    gap: 4,
  },
  attendeeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  attendeeStatus: {
    fontWeight: '600',
  },
  statusDialog: {
    width: '92%',
    maxWidth: 400,
    alignSelf: 'center',
    elevation: 0,
  },
  statusDialogInner: {
    marginTop: 0,
    paddingTop: 20,
    paddingHorizontal: 24,
    paddingBottom: 14,
    gap: 14,
  },
  statusDialogTitle: {
    fontWeight: '600',
  },
  statusDialogOptions: {
    gap: 8,
  },
  statusOptionButton: {
    width: '100%',
    minHeight: MIN_TOUCH,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusOptionLabel: {
    fontWeight: '600',
    letterSpacing: 0.1,
    textAlign: 'center',
  },
  statusDialogFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
});
