import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { Card, Dialog, Portal, useTheme } from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { AccessibleChip } from '../components/AccessibleChip';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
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
import type { AppTheme } from '../theme/theme';
import {
  AttendanceStatus,
  AttendeeItem,
  EventStatus,
  getAllowedTransitions,
  isFinalEventStatus,
  LocalEvent,
} from '../types/Event';
import type { AppStackParamList } from '../types/navigation';

type Props = NativeStackScreenProps<AppStackParamList, 'EventDetail'>;

export const EventDetailScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme<AppTheme>();
  const { user } = useAuth();
  const { preferences } = usePreferences();
  const { events, exploreEvents, getEventById, changeStatus, deleteEvent, setAttendance } = useEvents();
  const headerRef = useFocusOnMount();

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

  if (!event) {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <EmptyState
          icon="calendar-remove-outline"
          title="Evento no encontrado"
          description="Es posible que este evento haya sido eliminado o no esté disponible."
          actionLabel="Volver"
          onAction={() => navigation.goBack()}
        />
      </View>
    );
  }

  const allowedTransitions = getAllowedTransitions(event.estado);
  const isFinal = isFinalEventStatus(event.estado);
  const canRsvp = event.estado === 'publicado' || event.estado === 'en_curso';

  const handleStatusChange = async (nextStatus: EventStatus) => {
    setStatusDialogOpen(false);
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
    } else if (eventReminders.length >= 4) {
      setErrorMessage('Máximo 4 recordatorios por evento.');
      return;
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

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      contentContainerStyle={styles.content}
    >
      <AppText
        ref={headerRef as never}
        variant="headlineSmall"
        accessibilityRole="header"
        testID="detail-title"
        style={[styles.title, { color: theme.colors.onBackground }]}
      >
        {event.titulo}
      </AppText>

      <View style={styles.statusRow}>
        <StatusChip estado={event.estado} testID="detail-status-chip" />
        <AppText variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant }}>
          {event.visibilidad === 'publico' ? 'Público' : 'Privado'} ·{' '}
          {EVENT_MESSAGES.categoryLabels[event.categoria]}
        </AppText>
      </View>

      {message ? <LiveRegion message={message} visible politeness="polite" /> : null}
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
          <AppText variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>
            Inicio
          </AppText>
          <AppText variant="bodyLarge" style={styles.fieldValue}>
            {formatDateTimeCL(event.startsAt, event.zonaHoraria)}
          </AppText>

          <AppText variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>
            Término
          </AppText>
          <AppText variant="bodyLarge" style={styles.fieldValue}>
            {formatDateTimeCL(event.endsAt, event.zonaHoraria)}
          </AppText>

          <AppText variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>
            Lugar
          </AppText>
          <AppText variant="bodyLarge" style={styles.fieldValue}>
            {event.lugar ?? EVENT_MESSAGES.noLocation}
          </AppText>
          {event.latitude !== null && event.longitude !== null ? (
            <View style={styles.mapBlock}>
              <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                Coordenadas: {event.latitude.toFixed(4)}, {event.longitude.toFixed(4)}
              </AppText>
              <AppButton
                label={SHARE_MESSAGES.openMap}
                icon="map-marker-radius-outline"
                mode="outlined"
                onPress={() => {
                  const links = mapLinks(event.latitude!, event.longitude!, event.lugar);
                  void Linking.openURL(links.osmUrl);
                }}
                testID="detail-open-map"
                style={styles.mapBtn}
              />
            </View>
          ) : null}

          {event.descripcion ? (
            <>
              <AppText variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>
                Descripción
              </AppText>
              <AppText variant="bodyMedium" style={styles.fieldValue}>
                {event.descripcion}
              </AppText>
            </>
          ) : null}

          {event.etiquetas.length > 0 ? (
            <>
              <AppText variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>
                Etiquetas
              </AppText>
              <AppText variant="bodyMedium" style={styles.fieldValue}>
                {event.etiquetas.map((t) => `#${t}`).join('  ')}
              </AppText>
            </>
          ) : null}

          <AppText variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>
            Asistentes confirmados
          </AppText>
          <AppText variant="bodyLarge" testID="detail-confirmed-count">
            {event.cupo
              ? `${event.asistentesConfirmados} de ${event.cupo}`
              : `${event.asistentesConfirmados}`}
          </AppText>

          <View style={styles.shareActions}>
            <AppButton
              label={A11Y_LABELS.shareEvent}
              icon="share-variant"
              mode="outlined"
              onPress={() => setShareSheetOpen(true)}
              testID="detail-share-button"
            />
            {event.remoteId ? (
              <AppButton
                label="Agregar a mi calendario (.ics)"
                icon="calendar-export"
                mode="outlined"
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
                testID="detail-export-ics-button"
              />
            ) : null}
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
          <AppText
            variant="titleMedium"
            accessibilityRole="header"
            style={styles.sectionHeader}
          >
            Tu asistencia
          </AppText>
          {!canRsvp ? (
            <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              La confirmación de asistencia solo está disponible en eventos publicados o en curso.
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
          <AppText
            variant="titleMedium"
            accessibilityRole="header"
            style={styles.sectionHeader}
          >
            Recordatorios de este evento
          </AppText>
          {user?.plan !== 'premium' ? (
            <AppText
              variant="bodySmall"
              style={[styles.fieldValue, { color: theme.colors.onSurfaceVariant }]}
            >
              Plan gratuito: 1 recordatorio por evento. Múltiples antelaciones:{' '}
              {CALENDAR_MESSAGES.availableInPremium}.
            </AppText>
          ) : null}
          <View style={styles.statusRow}>
            <AccessibleChip
              label="24 h"
              selected={eventReminders.includes(1440)}
              onPress={() => void handleToggleEventReminder(1440)}
              testID="detail-rem-1440"
            />
            <AccessibleChip
              label="1 h"
              selected={eventReminders.includes(60)}
              onPress={() => void handleToggleEventReminder(60)}
              testID="detail-rem-60"
            />
            <AccessibleChip
              label="15 min"
              selected={eventReminders.includes(15)}
              onPress={() => void handleToggleEventReminder(15)}
              testID="detail-rem-15"
            />
          </View>
        </Card.Content>
      </Card>

      {isOwner ? (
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
            <AppText
              variant="titleMedium"
              accessibilityRole="header"
              style={styles.sectionHeader}
            >
              Gestión del evento
            </AppText>

            {isFinal ? (
              <AppText
                variant="bodySmall"
                style={[styles.fieldValue, { color: theme.colors.onSurfaceVariant }]}
              >
                {EVENT_MESSAGES.readOnlyFinal}
              </AppText>
            ) : null}

            <View style={styles.actionsColumn}>
              {!isFinal ? (
                <AppButton
                  label={A11Y_LABELS.editEvent}
                  icon="pencil-outline"
                  mode="outlined"
                  onPress={() => navigation.navigate('EventForm', { eventId: event.id })}
                  testID="detail-edit-button"
                />
              ) : null}

              {allowedTransitions.length > 0 ? (
                <AppButton
                  label={A11Y_LABELS.changeStatus}
                  accessibilityHint={A11Y_LABELS.changeStatusHint}
                  icon="swap-horizontal"
                  onPress={() => setStatusDialogOpen(true)}
                  testID="detail-status-button"
                />
              ) : null}

              <AppButton
                label={A11Y_LABELS.deleteEvent}
                icon="trash-can-outline"
                mode="outlined"
                danger
                onPress={() => setDeleteDialogOpen(true)}
                testID="detail-delete-button"
              />
            </View>
          </Card.Content>
        </Card>
      ) : null}

      {isOwner ? (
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
            <AppText
              variant="titleMedium"
              accessibilityRole="header"
              style={styles.sectionHeader}
            >
              Lista de asistentes ({attendees.length})
            </AppText>
            {attendees.length === 0 ? (
              <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                Aún no hay respuestas registradas para este evento.
              </AppText>
            ) : (
              attendees.map((att) => (
                <View key={att.userId} style={styles.attendeeRow}>
                  <AppText variant="bodyMedium">{att.nombre}</AppText>
                  <AppText variant="labelMedium" style={{ color: theme.colors.primary }}>
                    {EVENT_MESSAGES.rsvpLabels[att.estado]}
                  </AppText>
                </View>
              ))
            )}
          </Card.Content>
        </Card>
      ) : null}

      <SimilarEvents
        event={event}
        localPool={[...events, ...exploreEvents]}
        plan={user?.plan ?? 'free'}
        onSelectEvent={(item) => {
          const targetId = item.evento.localId ?? (item.evento.id ? `remote-${item.evento.id}` : null);
          if (targetId) {
            navigation.push('EventDetail', {
              eventId: targetId,
              remoteId: item.evento.id ?? undefined,
            });
          }
        }}
      />

      <ShareSheet
        visible={shareSheetOpen}
        event={event}
        onDismiss={() => setShareSheetOpen(false)}
      />

      <Portal>
        <Dialog visible={statusDialogOpen} onDismiss={() => setStatusDialogOpen(false)}>
          <View accessibilityViewIsModal>
            <Dialog.Title>{A11Y_LABELS.changeStatus}</Dialog.Title>
            <Dialog.Content>
              <View style={styles.actionsColumn}>
                {allowedTransitions.map((st) => (
                  <AppButton
                    key={st}
                    label={`Cambiar a ${EVENT_MESSAGES.statusLabels[st]}`}
                    mode="outlined"
                    testID={`transition-to-${st}`}
                    onPress={() => {
                      void handleStatusChange(st);
                    }}
                  />
                ))}
              </View>
            </Dialog.Content>
            <Dialog.Actions>
              <AppButton
                label={AUTH_MESSAGES.cancel}
                mode="text"
                onPress={() => setStatusDialogOpen(false)}
              />
            </Dialog.Actions>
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
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  title: { marginBottom: 8 },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  card: { marginBottom: 14 },
  fieldValue: { marginBottom: 10 },
  sectionHeader: { marginBottom: 10 },
  rsvpWrap: { marginTop: 8 },
  mapBlock: { marginBottom: 10 },
  mapBtn: { marginTop: 6, alignSelf: 'flex-start' },
  shareActions: { gap: 8, marginTop: 14 },
  actionsColumn: { gap: 10 },
  attendeeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
});
