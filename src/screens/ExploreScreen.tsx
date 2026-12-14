import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { TextInput, useTheme } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { AccessibleChip } from '../components/AccessibleChip';
import { AppText } from '../components/AppText';
import { EmptyState } from '../components/EmptyState';
import { EventCard } from '../components/EventCard';
import { LiveRegion } from '../components/LiveRegion';
import { RsvpSelector } from '../components/RsvpSelector';
import { A11Y_LABELS, EVENT_MESSAGES } from '../constants/messages';
import { useEvents } from '../context/EventsContext';
import { ApiError } from '../services/api';
import { isOnline } from '../services/network';
import type { AppTheme } from '../theme/theme';
import { EVENT_CATEGORIES, EventCategory } from '../types/Event';
import type { AppStackParamList } from '../types/navigation';

export const ExploreScreen: React.FC = () => {
  const theme = useTheme<AppTheme>();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { exploreEvents, refreshExplore, setAttendance } = useEvents();
  const headerRef = useFocusOnMount();

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<EventCategory | 'todas'>('todas');
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exploreEvents.filter((ev) => {
      if (categoryFilter !== 'todas' && ev.categoria !== categoryFilter) return false;
      if (q) {
        const hay = `${ev.titulo} ${ev.descripcion} ${ev.lugar ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [exploreEvents, categoryFilter, query]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshExplore();
    } finally {
      setRefreshing(false);
    }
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
          {EVENT_MESSAGES.exploreTitle}
        </AppText>

        {!isOnline() ? (
          <LiveRegion
            message="Sin conexión. Mostrando los últimos eventos públicos guardados."
            visible
            politeness="polite"
          />
        ) : null}

        {feedback ? (
          <LiveRegion message={feedback} visible politeness="polite" />
        ) : null}

        <TextInput
          label="Buscar eventos públicos"
          accessibilityLabel="Buscar eventos públicos"
          placeholder={EVENT_MESSAGES.searchPlaceholder}
          value={query}
          onChangeText={setQuery}
          mode="outlined"
          testID="explore-search-input"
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
          accessibilityLabel="Filtrar eventos públicos por categoría"
        >
          <AccessibleChip
            label="Todas"
            selected={categoryFilter === 'todas'}
            onPress={() => setCategoryFilter('todas')}
          />
          {EVENT_CATEGORIES.map((cat) => (
            <AccessibleChip
              key={cat}
              label={EVENT_MESSAGES.categoryLabels[cat]}
              selected={categoryFilter === cat}
              onPress={() => setCategoryFilter(cat)}
            />
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={filtered.length === 0 ? styles.emptyContainer : styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} />
        }
        renderItem={({ item }) => (
          <View style={styles.itemWrapper}>
            <EventCard
              event={item}
              onPress={() =>
                navigation.navigate('EventDetail', {
                  eventId: item.id,
                  remoteId: item.remoteId,
                })
              }
            />
            <View style={styles.quickRsvp}>
              <RsvpSelector
                value={item.miAsistencia}
                testIDPrefix={`explore-rsvp-${item.id}`}
                onSelect={async (next) => {
                  try {
                    await setAttendance(item.id, next);
                    setFeedback(
                      next === 'asistire'
                        ? EVENT_MESSAGES.rsvpConfirmed
                        : next === 'quizas'
                          ? EVENT_MESSAGES.rsvpMaybe
                          : next === 'no_asistire'
                            ? EVENT_MESSAGES.rsvpDeclined
                            : EVENT_MESSAGES.rsvpRemoved
                    );
                  } catch (err) {
                    setFeedback(
                      err instanceof ApiError
                        ? err.message
                        : 'No se pudo actualizar tu confirmación de asistencia.'
                    );
                  }
                }}
              />
            </View>
          </View>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="compass-outline"
            title={EVENT_MESSAGES.emptyExploreTitle}
            description={EVENT_MESSAGES.emptyExploreBody}
          />
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerBlock: { paddingHorizontal: 16, paddingTop: 12 },
  headerTitle: { marginBottom: 8 },
  searchInput: { marginBottom: 8 },
  filterRow: { paddingVertical: 4 },
  listContent: { padding: 16 },
  emptyContainer: { flexGrow: 1, padding: 16 },
  itemWrapper: { marginBottom: 12 },
  quickRsvp: { marginTop: -4, marginBottom: 8 },
});
