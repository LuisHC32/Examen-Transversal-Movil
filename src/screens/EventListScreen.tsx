import React, { useContext, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput as RNTextInput,
  View,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Dialog, Portal, Snackbar, useTheme } from 'react-native-paper';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { useFocusRing } from '../a11y/useFocusRing';
import { AccessibleChip } from '../components/AccessibleChip';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { AuthTertiaryButton } from '../components/AuthTertiaryButton';
import { EmptyState } from '../components/EmptyState';
import { EventCard } from '../components/EventCard';
import { LiveRegion } from '../components/LiveRegion';
import { SyncBanner } from '../components/SyncBanner';
import { A11Y_LABELS, AUTH_MESSAGES, EVENT_MESSAGES } from '../constants/messages';
import { useAuth } from '../context/AuthContext';
import { useEvents } from '../context/EventsContext';
import { useRealtime } from '../context/RealtimeContext';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import {
  EVENT_CATEGORIES,
  EVENT_STATUSES,
  EventCategory,
  EventStatus,
  LocalEvent,
} from '../types/Event';
import type { AppStackParamList, MainTabsParamList } from '../types/navigation';

type ScopeFilter = 'todos' | 'mios' | 'asistire';
type FilterPanel = 'dates' | 'status' | 'category' | null;

interface ScopeOption {
  key: ScopeFilter;
  label: string;
  testID: string;
}

const SCOPE_OPTIONS: ScopeOption[] = [
  { key: 'todos', label: 'Todos', testID: 'filter-scope-todos' },
  { key: 'mios', label: 'Creados por mí', testID: 'filter-scope-mios' },
  { key: 'asistire', label: 'Asistiré', testID: 'filter-scope-asistire' },
];

export const EventListScreen: React.FC = () => {
  const theme = useTheme<AppTheme>();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const route = useRoute<RouteProp<MainTabsParamList, 'MisEventos'>>();
  const { user } = useAuth();
  const {
    events,
    refreshing,
    online,
    syncing,
    pendingCount,
    blockedCount,
    lastSyncedCount,
    notice,
    clearNotice,
    refreshEvents,
    retryBlocked,
    deleteEvent,
    restoreDeletedEvent,
  } = useEvents();
  const { mode: realtimeMode } = useRealtime();
  const headerRef = useFocusOnMount();
  const createBtnFocus = useFocusRing();
  const dateBtnFocus = useFocusRing();
  const statusBtnFocus = useFocusRing();
  const categoryBtnFocus = useFocusRing();

  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [scope, setScope] = useState<ScopeFilter>('todos');
  const [statusFilter, setStatusFilter] = useState<EventStatus | 'todos'>('todos');
  const [categoryFilter, setCategoryFilter] = useState<EventCategory | 'todas'>('todas');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [activePanel, setActivePanel] = useState<FilterPanel>(null);

  const [pendingDelete, setPendingDelete] = useState<LocalEvent | null>(null);
  const [undoEvent, setUndoEvent] = useState<LocalEvent | null>(null);
  const [snackbarMessage, setSnackbarMessage] = useState<string | null>(null);

  useEffect(() => {
    if (route.params?.filterAmbito) {
      setScope(route.params.filterAmbito);
    }
  }, [route.params?.filterAmbito]);

  useEffect(() => {
    if (notice) {
      setSnackbarMessage(notice);
    }
  }, [notice]);

  const hasActiveFilters = Boolean(
    query.trim() ||
      scope !== 'todos' ||
      statusFilter !== 'todos' ||
      categoryFilter !== 'todas' ||
      dateFrom.trim() ||
      dateTo.trim()
  );

  const filteredEvents = useMemo(() => {
    const q = query.trim().toLowerCase();
    const fromMs = dateFrom.trim() ? new Date(`${dateFrom.trim()}T00:00:00`).getTime() : NaN;
    const toMs = dateTo.trim() ? new Date(`${dateTo.trim()}T23:59:59`).getTime() : NaN;

    return events.filter((ev) => {
      if (scope === 'mios' && user && ev.ownerId !== user.id) return false;
      if (
        scope === 'asistire' &&
        ev.miAsistencia !== 'asistire' &&
        ev.miAsistencia !== 'quizas'
      ) {
        return false;
      }
      if (statusFilter !== 'todos' && ev.estado !== statusFilter) return false;
      if (categoryFilter !== 'todas' && ev.categoria !== categoryFilter) return false;
      if (q) {
        const hay = `${ev.titulo} ${ev.descripcion} ${ev.lugar ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const evMs = new Date(ev.startsAt).getTime();
      if (!Number.isNaN(fromMs) && evMs < fromMs) return false;
      if (!Number.isNaN(toMs) && evMs > toMs) return false;
      return true;
    });
  }, [events, scope, user, statusFilter, categoryFilter, query, dateFrom, dateTo]);

  const clearAllFilters = () => {
    setQuery('');
    setScope('todos');
    setStatusFilter('todos');
    setCategoryFilter('todas');
    setDateFrom('');
    setDateTo('');
    setActivePanel(null);
  };

  const togglePanel = (panel: Exclude<FilterPanel, null>) => {
    setActivePanel((current) => (current === panel ? null : panel));
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    await deleteEvent(target.id);
    setUndoEvent(target);
    setSnackbarMessage(EVENT_MESSAGES.deleted);
  };

  const handleUndo = async () => {
    if (!undoEvent) return;
    const target = undoEvent;
    setUndoEvent(null);
    await restoreDeletedEvent(target);
  };

  const subtleBorderColor = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;

  const dateActive = activePanel === 'dates' || Boolean(dateFrom.trim() || dateTo.trim());
  const statusActive = activePanel === 'status' || statusFilter !== 'todos';
  const categoryActive = activePanel === 'category' || categoryFilter !== 'todas';

  const webInputStyle =
    Platform.OS === 'web'
      ? ({ outlineStyle: 'none', outlineWidth: 0 } as Record<string, unknown>)
      : undefined;

  const filtersHeader = (
    <View style={styles.filtersSection}>
      <LiveRegion message={snackbarMessage} politeness="polite" />

      <SyncBanner
        online={online}
        syncing={syncing}
        pendingCount={pendingCount}
        blockedCount={blockedCount}
        lastSyncedCount={lastSyncedCount}
        realtimeMode={realtimeMode}
        onRetryBlocked={() => {
          void retryBlocked();
        }}
      />

      {/* Scope Segmented Chips */}
      <View
        accessibilityRole="tablist"
        accessibilityLabel="Participación"
        style={[
          styles.segmentedControl,
          {
            backgroundColor: theme.custom.surfaceContainerLow,
            borderColor: subtleBorderColor,
            borderWidth: theme.custom.borderWidth,
          },
        ]}
      >
        {SCOPE_OPTIONS.map((opt) => {
          const isSelected = scope === opt.key;
          return (
            <Pressable
              key={opt.key}
              onPress={() => setScope(opt.key)}
              accessibilityRole="tab"
              accessibilityLabel={opt.label}
              accessibilityState={{ selected: isSelected }}
              testID={opt.testID}
              style={({ pressed }) => [
                styles.segmentTab,
                {
                  backgroundColor: isSelected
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
                  styles.segmentLabel,
                  {
                    color: isSelected ? theme.colors.onPrimary : theme.colors.onSurfaceVariant,
                  },
                ]}
              >
                {opt.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      {/* Date, Status & Category Filter Bar */}
      <View style={styles.filterPillBar} accessibilityLabel="Filtros de eventos">
        <Pressable
          onPress={() => togglePanel('dates')}
          accessibilityRole="button"
          accessibilityLabel={dateFrom || dateTo ? 'Filtrar fechas activas' : 'Filtrar fechas'}
          accessibilityState={{ expanded: activePanel === 'dates', selected: dateActive }}
          testID="filter-dates-button"
          {...dateBtnFocus.focusHandlers}
          style={({ pressed }) => [
            styles.filterPill,
            {
              backgroundColor: dateActive
                ? theme.colors.secondaryContainer
                : pressed
                  ? theme.custom.surfaceContainerLow
                  : theme.colors.surface,
              borderColor: dateActive ? theme.colors.primary : subtleBorderColor,
              borderWidth: dateActive ? 2 : theme.custom.borderWidth,
            },
            dateBtnFocus.focusRingStyle,
          ]}
        >
          <MaterialCommunityIcons
            name="calendar-today"
            size={15}
            color={dateActive ? theme.colors.onSecondaryContainer : theme.colors.primary}
            accessible={false}
            importantForAccessibility="no"
          />
          <AppText
            variant="labelMedium"
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[
              styles.filterPillText,
              {
                color: dateActive ? theme.colors.onSecondaryContainer : theme.colors.onSurface,
              },
            ]}
          >
            {dateFrom || dateTo ? 'Fechas ✓' : 'Fechas'}
          </AppText>
        </Pressable>

        <Pressable
          onPress={() => togglePanel('status')}
          accessibilityRole="button"
          accessibilityLabel="Filtrar por estado"
          accessibilityState={{ expanded: activePanel === 'status', selected: statusActive }}
          testID="filter-status-trigger"
          {...statusBtnFocus.focusHandlers}
          style={({ pressed }) => [
            styles.filterPill,
            {
              backgroundColor: statusActive
                ? theme.colors.secondaryContainer
                : pressed
                  ? theme.custom.surfaceContainerLow
                  : theme.colors.surface,
              borderColor: statusActive ? theme.colors.primary : subtleBorderColor,
              borderWidth: statusActive ? 2 : theme.custom.borderWidth,
            },
            statusBtnFocus.focusRingStyle,
          ]}
        >
          <AppText
            variant="labelMedium"
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[
              styles.filterPillText,
              {
                color: statusActive ? theme.colors.onSecondaryContainer : theme.colors.onSurface,
              },
            ]}
          >
            {statusFilter === 'todos' ? 'Estados' : EVENT_MESSAGES.statusLabels[statusFilter]}
          </AppText>
          <MaterialCommunityIcons
            name={activePanel === 'status' ? 'chevron-up' : 'chevron-down'}
            size={15}
            color={
              statusActive ? theme.colors.onSecondaryContainer : theme.colors.onSurfaceVariant
            }
            accessible={false}
            importantForAccessibility="no"
          />
        </Pressable>

        <Pressable
          onPress={() => togglePanel('category')}
          accessibilityRole="button"
          accessibilityLabel="Filtrar por categoría"
          accessibilityState={{ expanded: activePanel === 'category', selected: categoryActive }}
          testID="filter-category-trigger"
          {...categoryBtnFocus.focusHandlers}
          style={({ pressed }) => [
            styles.filterPill,
            {
              backgroundColor: categoryActive
                ? theme.colors.secondaryContainer
                : pressed
                  ? theme.custom.surfaceContainerLow
                  : theme.colors.surface,
              borderColor: categoryActive ? theme.colors.primary : subtleBorderColor,
              borderWidth: categoryActive ? 2 : theme.custom.borderWidth,
            },
            categoryBtnFocus.focusRingStyle,
          ]}
        >
          <AppText
            variant="labelMedium"
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[
              styles.filterPillText,
              {
                color: categoryActive ? theme.colors.onSecondaryContainer : theme.colors.onSurface,
              },
            ]}
          >
            {categoryFilter === 'todas'
              ? 'Categorías'
              : EVENT_MESSAGES.categoryLabels[categoryFilter]}
          </AppText>
          <MaterialCommunityIcons
            name={activePanel === 'category' ? 'chevron-up' : 'chevron-down'}
            size={15}
            color={
              categoryActive ? theme.colors.onSecondaryContainer : theme.colors.onSurfaceVariant
            }
            accessible={false}
            importantForAccessibility="no"
          />
        </Pressable>
      </View>

      {/* Expandable Inline Date Filter Panel */}
      {activePanel === 'dates' ? (
        <View
          style={[
            styles.expandablePanel,
            {
              backgroundColor: theme.custom.surfaceContainerLow,
              borderColor: subtleBorderColor,
              borderWidth: theme.custom.borderWidth,
            },
          ]}
        >
          <View style={styles.dateGrid}>
            <View style={styles.dateColumn}>
              <AppText
                variant="labelMedium"
                style={[styles.dateFieldLabel, { color: theme.colors.onSurfaceVariant }]}
              >
                Desde
              </AppText>
              <RNTextInput
                value={dateFrom}
                onChangeText={setDateFrom}
                placeholder="2026-12-01"
                placeholderTextColor={theme.custom.placeholderColor}
                accessibilityLabel="Fecha desde en formato año mes día"
                testID="filter-date-from"
                allowFontScaling
                style={[
                  styles.dateInput,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: subtleBorderColor,
                    borderWidth: theme.custom.borderWidth,
                    color: theme.colors.onSurface,
                    fontSize: theme.fonts.bodySmall.fontSize ?? 13,
                  },
                  webInputStyle,
                ]}
              />
            </View>
            <View style={styles.dateColumn}>
              <AppText
                variant="labelMedium"
                style={[styles.dateFieldLabel, { color: theme.colors.onSurfaceVariant }]}
              >
                Hasta
              </AppText>
              <RNTextInput
                value={dateTo}
                onChangeText={setDateTo}
                placeholder="2026-12-31"
                placeholderTextColor={theme.custom.placeholderColor}
                accessibilityLabel="Fecha hasta en formato año mes día"
                testID="filter-date-to"
                allowFontScaling
                style={[
                  styles.dateInput,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: subtleBorderColor,
                    borderWidth: theme.custom.borderWidth,
                    color: theme.colors.onSurface,
                    fontSize: theme.fonts.bodySmall.fontSize ?? 13,
                  },
                  webInputStyle,
                ]}
              />
            </View>
          </View>
          {dateFrom || dateTo ? (
            <View style={styles.panelFooter}>
              <AuthTertiaryButton
                label="Limpiar fechas"
                variant="labelMedium"
                onPress={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
                testID="filter-dates-clear"
              />
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Expandable Inline Status Panel */}
      {activePanel === 'status' ? (
        <View
          accessibilityLabel="Opciones de estado"
          style={[
            styles.expandablePanel,
            styles.chipTray,
            {
              backgroundColor: theme.custom.surfaceContainerLow,
              borderColor: subtleBorderColor,
              borderWidth: theme.custom.borderWidth,
            },
          ]}
        >
          <AccessibleChip
            label="Todos los estados"
            selected={statusFilter === 'todos'}
            onPress={() => setStatusFilter('todos')}
            testID="filter-status-todos"
            style={styles.trayChip}
          />
          {EVENT_STATUSES.map((st) => (
            <AccessibleChip
              key={st}
              label={EVENT_MESSAGES.statusLabels[st]}
              selected={statusFilter === st}
              onPress={() => setStatusFilter(st)}
              testID={`filter-status-${st}`}
              style={styles.trayChip}
            />
          ))}
        </View>
      ) : null}

      {/* Expandable Inline Category Panel */}
      {activePanel === 'category' ? (
        <View
          accessibilityLabel="Opciones de categoría"
          style={[
            styles.expandablePanel,
            styles.chipTray,
            {
              backgroundColor: theme.custom.surfaceContainerLow,
              borderColor: subtleBorderColor,
              borderWidth: theme.custom.borderWidth,
            },
          ]}
        >
          <AccessibleChip
            label="Todas las categorías"
            selected={categoryFilter === 'todas'}
            onPress={() => setCategoryFilter('todas')}
            testID="filter-cat-todas"
            style={styles.trayChip}
          />
          {EVENT_CATEGORIES.map((cat) => (
            <AccessibleChip
              key={cat}
              label={EVENT_MESSAGES.categoryLabels[cat]}
              selected={categoryFilter === cat}
              onPress={() => setCategoryFilter(cat)}
              testID={`filter-cat-${cat}`}
              style={styles.trayChip}
            />
          ))}
        </View>
      ) : null}

      {/* Compact Pill Search Bar */}
      <View
        style={[
          styles.searchBox,
          {
            backgroundColor: theme.colors.surface,
            borderColor: searchFocused ? theme.colors.primary : subtleBorderColor,
            borderWidth: searchFocused ? 2 : theme.custom.borderWidth,
          },
        ]}
      >
        <MaterialCommunityIcons
          name="magnify"
          size={18}
          color={searchFocused ? theme.colors.primary : theme.colors.onSurfaceVariant}
          style={styles.searchIcon}
          accessible={false}
          importantForAccessibility="no"
        />
        <RNTextInput
          value={query}
          onChangeText={setQuery}
          placeholder={EVENT_MESSAGES.searchPlaceholder}
          placeholderTextColor={theme.custom.placeholderColor}
          accessibilityLabel={A11Y_LABELS.searchInput}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          returnKeyType="search"
          testID="events-search-input"
          allowFontScaling
          style={[
            styles.searchInput,
            {
              color: theme.colors.onSurface,
              fontSize: theme.fonts.bodyMedium.fontSize ?? 14,
            },
            webInputStyle,
          ]}
        />
        {query ? (
          <Pressable
            onPress={() => setQuery('')}
            accessibilityRole="button"
            accessibilityLabel={A11Y_LABELS.clearSearch}
            testID="events-search-clear"
            style={styles.clearButton}
          >
            <MaterialCommunityIcons
              name="close"
              size={18}
              color={theme.colors.onSurfaceVariant}
              accessible={false}
              importantForAccessibility="no"
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );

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
              {EVENT_MESSAGES.myEventsTitle}
            </AppText>
          </View>

          <Pressable
            onPress={() => navigation.navigate('EventForm')}
            accessibilityRole="button"
            accessibilityLabel={A11Y_LABELS.newEventFab}
            testID="fab-new-event"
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

      {/* Main Scrollable Content */}
      <FlatList
        data={filteredEvents}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={filtersHeader}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.listContent,
          filteredEvents.length === 0 ? styles.listContentEmpty : undefined,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refreshEvents()}
            colors={[theme.colors.primary]}
            tintColor={theme.colors.primary}
          />
        }
        renderItem={({ item }) => (
          <EventCard
            event={item}
            onPress={() =>
              navigation.navigate('EventDetail', {
                eventId: item.id,
                remoteId: item.remoteId,
              })
            }
          />
        )}
        ListEmptyComponent={
          hasActiveFilters && events.length > 0 ? (
            <EmptyState
              icon="calendar-remove-outline"
              description={EVENT_MESSAGES.emptyFilteredBody}
              actionLabel={EVENT_MESSAGES.clearFilters}
              onAction={clearAllFilters}
            />
          ) : (
            <EmptyState
              icon="calendar-blank-outline"
              title={EVENT_MESSAGES.emptyMyEventsTitle}
              description={EVENT_MESSAGES.emptyMyEventsBody}
              actionLabel={EVENT_MESSAGES.createButton}
              onAction={() => navigation.navigate('EventForm')}
            />
          )
        }
      />

      <Portal>
        <Dialog
          visible={Boolean(pendingDelete)}
          onDismiss={() => setPendingDelete(null)}
        >
          <View accessibilityViewIsModal>
            <Dialog.Title>{EVENT_MESSAGES.deleteConfirmTitle}</Dialog.Title>
            <Dialog.Content>
              <AppText variant="bodyMedium">{EVENT_MESSAGES.deleteConfirmBody}</AppText>
            </Dialog.Content>
            <Dialog.Actions>
              <AppButton
                label={AUTH_MESSAGES.cancel}
                mode="text"
                onPress={() => setPendingDelete(null)}
              />
              <AppButton
                label={EVENT_MESSAGES.deleteConfirmAction}
                danger
                onPress={() => {
                  void confirmDelete();
                }}
              />
            </Dialog.Actions>
          </View>
        </Dialog>
      </Portal>

      <Snackbar
        visible={Boolean(snackbarMessage)}
        onDismiss={() => {
          setSnackbarMessage(null);
          setUndoEvent(null);
          clearNotice();
        }}
        duration={5000}
        action={
          undoEvent
            ? {
                label: EVENT_MESSAGES.undo,
                onPress: () => {
                  void handleUndo();
                },
              }
            : undefined
        }
      >
        {snackbarMessage ?? ''}
      </Snackbar>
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
  listContent: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 28,
  },
  listContentEmpty: {
    flexGrow: 1,
  },
  filtersSection: {
    gap: 10,
    marginBottom: 14,
  },
  segmentedControl: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 9999,
    padding: 4,
    gap: 4,
  },
  segmentTab: {
    flex: 1,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 4,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentLabel: {
    fontWeight: '600',
    textAlign: 'center',
  },
  filterPillBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filterPill: {
    flex: 1,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 8,
    borderRadius: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  filterPillText: {
    fontWeight: '600',
    flexShrink: 1,
  },
  expandablePanel: {
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  chipTray: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  trayChip: {
    marginRight: 0,
  },
  dateGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  dateColumn: {
    flex: 1,
    gap: 4,
  },
  dateFieldLabel: {
    fontWeight: '600',
  },
  dateInput: {
    minHeight: MIN_TOUCH,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  panelFooter: {
    alignItems: 'flex-end',
  },
  searchBox: {
    minHeight: MIN_TOUCH,
    borderRadius: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 6,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    minHeight: MIN_TOUCH,
    paddingVertical: 8,
    paddingRight: 8,
  },
  clearButton: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
