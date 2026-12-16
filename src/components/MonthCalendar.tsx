import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from 'react-native-paper';
import { useFocusRing } from '../a11y/useFocusRing';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import type { EventStatus, LocalEvent } from '../types/Event';
import { AppText } from './AppText';

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;

const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function eventToLocalDateKey(iso: string): string | null {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return toLocalDateKey(dt);
}

export function formatMonthYearEs(year: number, monthIndex: number): string {
  return `${MONTH_NAMES[monthIndex]} ${year}`;
}

export function formatDayHeadingEs(dateKey: string): string {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const d = Number(dStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return dateKey;
  }
  const monthLower = MONTH_NAMES[m]?.toLowerCase() ?? '';
  return `${d} de ${monthLower} de ${y}`;
}

interface CalendarCell {
  dateKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

function buildMonthGrid(year: number, monthIndex: number, todayKey: string): CalendarCell[][] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  // Monday = 0, Sunday = 6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const cellDate = new Date(year, monthIndex, 1 - startOffset + i);
    const key = toLocalDateKey(cellDate);
    cells.push({
      dateKey: key,
      dayNumber: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === monthIndex && cellDate.getFullYear() === year,
      isToday: key === todayKey,
    });
  }

  const weeks: CalendarCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

export interface MonthCalendarProps {
  year: number;
  monthIndex: number;
  selectedDateKey: string | null;
  eventsByDate: Record<string, LocalEvent[]>;
  onSelectDate: (dateKey: string) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
}

export const MonthCalendar: React.FC<MonthCalendarProps> = ({
  year,
  monthIndex,
  selectedDateKey,
  eventsByDate,
  onSelectDate,
  onPrevMonth,
  onNextMonth,
}) => {
  const theme = useTheme<AppTheme>();
  const prevFocus = useFocusRing();
  const nextFocus = useFocusRing();

  const today = useMemo(() => new Date(), []);
  const todayKey = toLocalDateKey(today);

  const weeks = useMemo(
    () => buildMonthGrid(year, monthIndex, todayKey),
    [year, monthIndex, todayKey]
  );

  const subtleBorderColor = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;

  const dotColorForStatus = (status: EventStatus, isSelected: boolean): string => {
    if (isSelected) return theme.colors.onPrimary;
    if (status === 'cancelado') return theme.colors.error;
    if (status === 'suspendido') return theme.custom.statusColors.suspendido.border;
    if (status === 'publicado' || status === 'en_curso') return theme.colors.primary;
    return theme.colors.outline;
  };

  return (
    <View
      accessibilityLabel={`Calendario de ${formatMonthYearEs(year, monthIndex)}`}
      style={[
        styles.calendarCard,
        {
          backgroundColor: theme.colors.surface,
          borderColor: subtleBorderColor,
          borderWidth: theme.custom.borderWidth,
          borderRadius: theme.custom.altoContraste ? 12 : 24,
        },
      ]}
    >
      {/* Month Header: Title Left, Arrows Right */}
      <View style={styles.monthHeader}>
        <AppText
          variant="titleLarge"
          testID="cal-month-title"
          style={[styles.monthTitle, { color: theme.colors.onSurface }]}
        >
          {formatMonthYearEs(year, monthIndex)}
        </AppText>

        <View style={styles.monthArrows}>
          <Pressable
            onPress={onPrevMonth}
            accessibilityRole="button"
            accessibilityLabel="Mes anterior"
            testID="cal-prev-month"
            {...prevFocus.focusHandlers}
            style={({ pressed }) => [
              styles.navIconButton,
              {
                backgroundColor: pressed ? theme.custom.surfaceContainer : 'transparent',
              },
              prevFocus.focusRingStyle,
            ]}
          >
            <MaterialCommunityIcons
              name="chevron-left"
              size={22}
              color={theme.colors.onSurfaceVariant}
              accessible={false}
              importantForAccessibility="no"
            />
          </Pressable>

          <Pressable
            onPress={onNextMonth}
            accessibilityRole="button"
            accessibilityLabel="Mes siguiente"
            testID="cal-next-month"
            {...nextFocus.focusHandlers}
            style={({ pressed }) => [
              styles.navIconButton,
              {
                backgroundColor: pressed ? theme.custom.surfaceContainer : 'transparent',
              },
              nextFocus.focusRingStyle,
            ]}
          >
            <MaterialCommunityIcons
              name="chevron-right"
              size={22}
              color={theme.colors.onSurfaceVariant}
              accessible={false}
              importantForAccessibility="no"
            />
          </Pressable>
        </View>
      </View>

      {/* Weekday Labels */}
      <View style={styles.weekRow}>
        {WEEKDAYS.map((wd) => (
          <View key={wd} style={styles.weekdayCell}>
            <AppText
              variant="labelMedium"
              style={[styles.weekdayLabel, { color: theme.colors.onSurfaceVariant }]}
            >
              {wd}
            </AppText>
          </View>
        ))}
      </View>

      {/* Days Grid */}
      <View style={styles.grid}>
        {weeks.map((week, wIdx) => (
          <View key={`week-${wIdx}`} style={styles.weekRow}>
            {week.map((cell) => {
              const dayEvents = eventsByDate[cell.dateKey] ?? [];
              const isSelected = selectedDateKey === cell.dateKey;
              const eventCount = dayEvents.length;
              const countDesc =
                eventCount === 0
                  ? 'sin eventos'
                  : eventCount === 1
                    ? '1 evento'
                    : `${eventCount} eventos`;

              return (
                <View key={cell.dateKey} style={styles.daySlot}>
                  <Pressable
                    onPress={() => onSelectDate(cell.dateKey)}
                    accessibilityRole="button"
                    accessibilityLabel={`${formatDayHeadingEs(cell.dateKey)}, ${countDesc}`}
                    accessibilityState={{ selected: isSelected }}
                    testID={`cal-day-${cell.dateKey}`}
                    style={({ pressed }) => [
                      styles.dayCircle,
                      {
                        backgroundColor: isSelected
                          ? theme.colors.primary
                          : pressed
                            ? cell.isToday
                              ? theme.custom.tertiaryHoverBg
                              : theme.custom.surfaceContainer
                            : 'transparent',
                        borderColor:
                          cell.isToday && !isSelected
                            ? theme.colors.primary
                            : isSelected && theme.custom.altoContraste
                              ? theme.colors.outline
                              : 'transparent',
                        borderWidth: cell.isToday && !isSelected ? theme.custom.borderWidth : 0,
                      },
                    ]}
                  >
                    <AppText
                      variant="bodyMedium"
                      style={[
                        styles.dayNumber,
                        {
                          color: isSelected
                            ? theme.colors.onPrimary
                            : cell.isToday
                              ? theme.colors.primary
                              : cell.inCurrentMonth
                                ? theme.colors.onSurface
                                : theme.colors.onSurfaceVariant,
                          opacity: cell.inCurrentMonth || isSelected || cell.isToday ? 1 : 0.55,
                          fontWeight: isSelected || cell.isToday || eventCount > 0 ? '600' : '400',
                        },
                      ]}
                    >
                      {cell.dayNumber}
                    </AppText>

                    {eventCount > 0 ? (
                      <View
                        style={styles.dotsStrip}
                        accessible={false}
                        importantForAccessibility="no-hide-descendants"
                      >
                        {dayEvents.slice(0, 3).map((ev) => (
                          <View
                            key={ev.id}
                            style={[
                              styles.eventDot,
                              { backgroundColor: dotColorForStatus(ev.estado, isSelected) },
                            ]}
                          />
                        ))}
                      </View>
                    ) : null}
                  </Pressable>
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  calendarCard: {
    padding: 16,
    gap: 14,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  monthTitle: {
    fontWeight: '600',
  },
  monthArrows: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  navIconButton: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: {
    gap: 4,
  },
  weekRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  weekdayCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 4,
  },
  weekdayLabel: {
    fontWeight: '600',
  },
  daySlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircle: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  dayNumber: {
    fontVariant: ['tabular-nums'],
  },
  dotsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  eventDot: {
    width: 6,
    height: 6,
    borderRadius: 9999,
  },
});
