import React, { useContext, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { NavigationContext } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from 'react-native-paper';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { useFocusRing } from '../a11y/useFocusRing';
import { AppText } from '../components/AppText';
import { AuthTertiaryButton } from '../components/AuthTertiaryButton';
import { EmptyState } from '../components/EmptyState';
import { EventCard } from '../components/EventCard';
import {
  eventToLocalDateKey,
  formatDayHeadingEs,
  formatMonthYearEs,
  MonthCalendar,
} from '../components/MonthCalendar';
import { A11Y_LABELS, EVENT_MESSAGES } from '../constants/messages';
import { useEvents } from '../context/EventsContext';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import type { LocalEvent } from '../types/Event';
import type { AppStackParamList } from '../types/navigation';

export const CalendarsScreen: React.FC = () => {
  const theme = useTheme<AppTheme>();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const navigation = useContext(NavigationContext) as
    | NativeStackNavigationProp<AppStackParamList>
    | undefined;

  let events: LocalEvent[] = [];
  try {
    events = useEvents().events;
  } catch {
    events = [];
  }

  const headerRef = useFocusOnMount();
  const createBtnFocus = useFocusRing();
  const settingsBtnFocus = useFocusRing();

  const initialDate = useMemo(() => new Date(), []);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  const eventsByDate = useMemo(() => {
    const map: Record<string, LocalEvent[]> = {};
    for (const ev of events) {
      const key = eventToLocalDateKey(ev.startsAt);
      if (!key) continue;
      if (!map[key]) map[key] = [];
      map[key].push(ev);
    }
    return map;
  }, [events]);

  const monthPrefix = useMemo(
    () => `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`,
    [viewYear, viewMonth]
  );

  const visibleEvents = useMemo(() => {
    if (selectedDateKey) {
      return eventsByDate[selectedDateKey] ?? [];
    }
    return events.filter((ev) => {
      const key = eventToLocalDateKey(ev.startsAt);
      return key ? key.startsWith(monthPrefix) : false;
    });
  }, [events, eventsByDate, monthPrefix, selectedDateKey]);

  const handlePrevMonth = () => {
    setSelectedDateKey(null);
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    setSelectedDateKey(null);
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDate = (dateKey: string) => {
    if (selectedDateKey === dateKey) {
      setSelectedDateKey(null);
      return;
    }
    const [yStr, mStr] = dateKey.split('-');
    const y = Number(yStr);
    const m = Number(mStr) - 1;
    if (Number.isFinite(y) && Number.isFinite(m) && (y !== viewYear || m !== viewMonth)) {
      setViewYear(y);
      setViewMonth(m);
    }
    setSelectedDateKey(dateKey);
  };

  const subtleBorderColor = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;

  const agendaTitle = selectedDateKey
    ? formatDayHeadingEs(selectedDateKey)
    : `Eventos de ${formatMonthYearEs(viewYear, viewMonth).toLowerCase()}`;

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
              Calendario
            </AppText>
          </View>

          <View style={styles.topBarActions}>
            <Pressable
              onPress={() => {
                navigation?.navigate('CalendarSettings');
              }}
              accessibilityRole="button"
              accessibilityLabel="Configuración y sincronización de calendarios"
              testID="cal-open-settings"
              {...settingsBtnFocus.focusHandlers}
              style={({ pressed }) => [
                styles.topIconButton,
                {
                  backgroundColor: pressed ? theme.custom.surfaceContainer : 'transparent',
                },
                settingsBtnFocus.focusRingStyle,
              ]}
            >
              <MaterialCommunityIcons
                name="cog-outline"
                size={20}
                color={theme.colors.onSurfaceVariant}
                accessible={false}
                importantForAccessibility="no"
              />
            </Pressable>

            <Pressable
              onPress={() => {
                navigation?.navigate('EventForm');
              }}
              accessibilityRole="button"
              accessibilityLabel={A11Y_LABELS.newEventFab}
              testID="cal-create-event"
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
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 32 + insets.bottom },
        ]}
      >
        {/* Interactive Monthly Calendar */}
        <MonthCalendar
          year={viewYear}
          monthIndex={viewMonth}
          selectedDateKey={selectedDateKey}
          eventsByDate={eventsByDate}
          onSelectDate={handleSelectDate}
          onPrevMonth={handlePrevMonth}
          onNextMonth={handleNextMonth}
        />

        {/* Agenda for Selected Day or Month */}
        <View style={styles.agendaSection}>
          <View style={styles.agendaHeader}>
            <AppText
              variant="titleMedium"
              testID="cal-agenda-heading"
              style={[styles.sectionTitle, { color: theme.colors.onSurface }]}
            >
              {agendaTitle}
            </AppText>

            <View style={styles.agendaRight}>
              {selectedDateKey ? (
                <AuthTertiaryButton
                  label="Ver todo el mes"
                  variant="labelMedium"
                  onPress={() => setSelectedDateKey(null)}
                  testID="cal-show-month"
                />
              ) : null}

              <View
                style={[
                  styles.countPill,
                  {
                    backgroundColor: theme.colors.secondaryContainer,
                  },
                ]}
              >
                <AppText
                  variant="labelMedium"
                  style={[styles.countPillText, { color: theme.colors.onSecondaryContainer }]}
                >
                  {visibleEvents.length}
                </AppText>
              </View>
            </View>
          </View>

          {visibleEvents.length === 0 ? (
            <EmptyState
              icon="calendar-blank-outline"
              description={
                selectedDateKey
                  ? 'No hay eventos programados para este día.'
                  : 'No tienes eventos programados en este mes.'
              }
              actionLabel={EVENT_MESSAGES.createButton}
              onAction={() => {
                navigation?.navigate('EventForm');
              }}
            />
          ) : (
            <View style={styles.eventsList}>
              {visibleEvents.map((ev) => (
                <EventCard
                  key={ev.id}
                  event={ev}
                  testID={`cal-event-card-${ev.id}`}
                  onPress={() => {
                    navigation?.navigate('EventDetail', {
                      eventId: ev.id,
                      remoteId: ev.remoteId,
                    });
                  }}
                />
              ))}
            </View>
          )}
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
  topBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  topIconButton: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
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
    gap: 20,
  },
  agendaSection: {
    gap: 12,
  },
  agendaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  agendaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontWeight: '600',
    letterSpacing: 0.1,
    flexShrink: 1,
  },
  countPill: {
    minWidth: 28,
    minHeight: 28,
    paddingHorizontal: 10,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countPillText: {
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  eventsList: {
    gap: 2,
  },
});
