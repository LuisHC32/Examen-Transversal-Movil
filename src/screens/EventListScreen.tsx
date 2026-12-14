import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Dialog, FAB, Portal, Snackbar, TextInput, useTheme } from 'react-native-paper';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { AccessibleChip } from '../components/AccessibleChip';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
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

export const EventListScreen: React.FC = () => {
  const theme = useTheme<AppTheme>();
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
  const searchInputRef = useRef<{ focus?: () => void } | null>(null);

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<ScopeFilter>('todos');
  const [statusFilter, setStatusFilter] = useState<EventStatus | 'todos'>('todos');
  const [categoryFilter, setCategoryFilter] = useState<EventCategory | 'todas'>('todas');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [dateDialogVisible, setDateDialogVisible] = useState(false);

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

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.headerBlock}>
        <AppText
          ref={headerRef as never}
          variant="headlineSmall"
          accessibilityRole="header"
          style={[styles.headerTitle, { color: theme.colors.onBackground }]}
        >
          {EVENT_MESSAGES.myEventsTitle}
        </AppText>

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

        <TextInput
          ref={searchInputRef as never}
          label={A11Y_LABELS.searchInput}
          accessibilityLabel={A11Y_LABELS.searchInput}
          placeholder={EVENT_MESSAGES.searchPlaceholder}
          value={query}
          onChangeText={setQuery}
          mode="outlined"
          testID="events-search-input"
          right={
            query ? (
              <TextInput.Icon
                icon="close"
                accessibilityLabel={A11Y_LABELS.clearSearch}
                onPress={() => setQuery('')}
              />
            ) : undefined
          }
          style={styles.searchInput}
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
          accessibilityLabel="Filtros de ámbito y fechas"
        >
          <AccessibleChip
            label="Todos"
            selected={scope === 'todos'}
            onPress={() => setScope('todos')}
            testID="filter-scope-todos"
          />
          <AccessibleChip
            label="Creados por mí"
            selected={scope === 'mios'}
            onPress={() => setScope('mios')}
            testID="filter-scope-mios"
          />
          <AccessibleChip
            label="Asistiré"
            selected={scope === 'asistire'}
            onPress={() => setScope('asistire')}
            testID="filter-scope-asistire"
          />
          <AccessibleChip
            label={dateFrom || dateTo ? 'Fechas activas' : 'Filtrar fechas'}
            selected={Boolean(dateFrom || dateTo)}
            onPress={() => setDateDialogVisible(true)}
            testID="filter-dates-button"
          />
        </ScrollView>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
          accessibilityLabel="Filtros por estado"
        >
          <AccessibleChip
            label="Todos los estados"
            selected={statusFilter === 'todos'}
            onPress={() => setStatusFilter('todos')}
            testID="filter-status-todos"
          />
          {EVENT_STATUSES.map((st) => (
            <AccessibleChip
              key={st}
              label={EVENT_MESSAGES.statusLabels[st]}
              selected={statusFilter === st}
              onPress={() => setStatusFilter(st)}
              testID={`filter-status-${st}`}
            />
          ))}
        </ScrollView>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
          accessibilityLabel="Filtros por categoría"
        >
          <AccessibleChip
            label="Todas las categorías"
            selected={categoryFilter === 'todas'}
            onPress={() => setCategoryFilter('todas')}
            testID="filter-cat-todas"
          />
          {EVENT_CATEGORIES.map((cat) => (
            <AccessibleChip
              key={cat}
              label={EVENT_MESSAGES.categoryLabels[cat]}
              selected={categoryFilter === cat}
              onPress={() => setCategoryFilter(cat)}
              testID={`filter-cat-${cat}`}
            />
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={filteredEvents}
        keyExtractor={(item) => item.id}
        contentContainerStyle={
          filteredEvents.length === 0 ? styles.emptyContainer : styles.listContent
        }
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void refreshEvents()} />
        }
        renderItem={({ item }) => (
          <View>
            <EventCard
              event={item}
              onPress={() =>
                navigation.navigate('EventDetail', {
                  eventId: item.id,
                  remoteId: item.remoteId,
                })
              }
            />
          </View>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="calendar-blank-outline"
            title={EVENT_MESSAGES.emptyMyEventsTitle}
            description={EVENT_MESSAGES.emptyMyEventsBody}
            actionLabel={EVENT_MESSAGES.createButton}
            onAction={() => navigation.navigate('EventForm')}
          />
        }
      />

      <FAB
        icon="plus"
        label={A11Y_LABELS.newEventFab}
        accessibilityLabel={A11Y_LABELS.newEventFab}
        accessibilityRole="button"
        onPress={() => navigation.navigate('EventForm')}
        testID="fab-new-event"
        style={[styles.fab, { backgroundColor: theme.colors.primary }]}
        color={theme.colors.onPrimary}
      />

      <Portal>
        <Dialog
          visible={dateDialogVisible}
          onDismiss={() => setDateDialogVisible(false)}
        >
          <View accessibilityViewIsModal>
            <Dialog.Title>Filtrar por rango de fechas</Dialog.Title>
            <Dialog.Content>
              <TextInput
                label="Desde (AAAA-MM-DD)"
                accessibilityLabel="Fecha desde en formato año mes día"
                value={dateFrom}
                onChangeText={setDateFrom}
                mode="outlined"
                placeholder="2026-12-01"
                style={styles.dialogInput}
              />
              <TextInput
                label="Hasta (AAAA-MM-DD)"
                accessibilityLabel="Fecha hasta en formato año mes día"
                value={dateTo}
                onChangeText={setDateTo}
                mode="outlined"
                placeholder="2026-12-31"
              />
            </Dialog.Content>
            <Dialog.Actions>
              <AppButton
                label="Limpiar"
                mode="text"
                onPress={() => {
                  setDateFrom('');
                  setDateTo('');
                  setDateDialogVisible(false);
                }}
              />
              <AppButton
                label="Aplicar"
                onPress={() => setDateDialogVisible(false)}
              />
            </Dialog.Actions>
          </View>
        </Dialog>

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
  container: { flex: 1 },
  headerBlock: { paddingHorizontal: 16, paddingTop: 12 },
  headerTitle: { marginBottom: 8 },
  searchInput: { marginBottom: 8 },
  filterRow: { paddingVertical: 4 },
  listContent: { padding: 16, paddingBottom: 96 },
  emptyContainer: { flexGrow: 1, padding: 16 },
  fab: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
  },
  dialogInput: { marginBottom: 10 },
});
