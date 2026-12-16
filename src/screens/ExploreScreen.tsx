import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput as RNTextInput,
  View,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from 'react-native-paper';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { useFocusRing } from '../a11y/useFocusRing';
import { AppText } from '../components/AppText';
import { EmptyState } from '../components/EmptyState';
import { buildEventCardAccessibilityLabel } from '../components/EventCard';
import { LiveRegion } from '../components/LiveRegion';
import { RsvpSelector } from '../components/RsvpSelector';
import { StatusChip } from '../components/StatusChip';
import { A11Y_LABELS, EVENT_MESSAGES } from '../constants/messages';
import { useEvents } from '../context/EventsContext';
import { ApiError } from '../services/api';
import { formatDateTimeCL } from '../services/dates';
import { isOnline } from '../services/network';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import { EVENT_CATEGORIES, EventCategory, LocalEvent } from '../types/Event';
import type { AppStackParamList } from '../types/navigation';

interface ExploreEventCardProps {
  event: LocalEvent;
  onOpenDetail: () => void;
  onSelectRsvp: (next: LocalEvent['miAsistencia']) => Promise<void>;
}

const ExploreEventCard: React.FC<ExploreEventCardProps> = ({
  event,
  onOpenDetail,
  onSelectRsvp,
}) => {
  const theme = useTheme<AppTheme>();
  const { focusHandlers, focusRingStyle } = useFocusRing();
  const subtleBorderColor = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;

  return (
    <View
      style={[
        styles.exploreCard,
        {
          backgroundColor: theme.colors.surface,
          borderColor: subtleBorderColor,
          borderWidth: theme.custom.borderWidth,
          borderRadius: theme.custom.altoContraste ? 12 : 24,
        },
      ]}
    >
      <Pressable
        onPress={onOpenDetail}
        accessible
        accessibilityRole="button"
        accessibilityLabel={buildEventCardAccessibilityLabel(event)}
        accessibilityHint={A11Y_LABELS.openEventHint}
        testID={`explore-card-${event.id}`}
        {...focusHandlers}
        style={({ pressed }) => [
          styles.cardBody,
          { opacity: pressed ? 0.85 : 1 },
          focusRingStyle,
        ]}
      >
        <View style={styles.badgeRow}>
          <StatusChip estado={event.estado} />
          <View
            style={[
              styles.categoryPill,
              {
                backgroundColor: theme.custom.surfaceContainerLow,
                borderColor: subtleBorderColor,
                borderWidth: theme.custom.borderWidth,
              },
            ]}
          >
            <AppText
              variant="labelMedium"
              style={[styles.categoryLabel, { color: theme.colors.onSurfaceVariant }]}
            >
              {EVENT_MESSAGES.categoryLabels[event.categoria]}
            </AppText>
          </View>
        </View>

        <AppText
          variant="titleMedium"
          numberOfLines={2}
          ellipsizeMode="tail"
          style={[styles.eventTitle, { color: theme.colors.onSurface }]}
        >
          {event.titulo}
        </AppText>

        <View style={styles.metaGroup}>
          <View style={styles.metaLine}>
            <MaterialCommunityIcons
              name="clock-outline"
              size={16}
              color={theme.colors.onSurfaceVariant}
              style={styles.metaIcon}
              accessible={false}
              importantForAccessibility="no"
            />
            <AppText
              variant="bodySmall"
              style={[styles.dateText, { color: theme.colors.onSurfaceVariant }]}
            >
              {formatDateTimeCL(event.startsAt, event.zonaHoraria)}
            </AppText>
          </View>

          <View style={styles.metaLine}>
            <MaterialCommunityIcons
              name="map-marker-outline"
              size={16}
              color={theme.colors.onSurfaceVariant}
              style={styles.metaIcon}
              accessible={false}
              importantForAccessibility="no"
            />
            <AppText
              variant="bodySmall"
              numberOfLines={1}
              ellipsizeMode="tail"
              style={[styles.locationText, { color: theme.colors.onSurfaceVariant }]}
            >
              {event.lugar ?? EVENT_MESSAGES.noLocation}
            </AppText>
          </View>
        </View>
      </Pressable>

      <View
        style={[
          styles.rsvpDividerSection,
          {
            borderTopColor: subtleBorderColor,
            borderTopWidth: theme.custom.borderWidth,
          },
        ]}
      >
        {event.estado === 'suspendido' ? (
          <AppText
            variant="bodySmall"
            style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8 }}
          >
            {EVENT_MESSAGES.suspendedRsvpNotice}
          </AppText>
        ) : null}
        <RsvpSelector
          value={event.miAsistencia}
          disabled={event.estado !== 'publicado' && event.estado !== 'en_curso'}
          testIDPrefix={`explore-rsvp-${event.id}`}
          onSelect={(next) => {
            void onSelectRsvp(next);
          }}
        />
      </View>
    </View>
  );
};

export const ExploreScreen: React.FC = () => {
  const theme = useTheme<AppTheme>();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { events, exploreEvents, refreshExplore, setAttendance } = useEvents();
  const headerRef = useFocusOnMount();
  const createBtnFocus = useFocusRing();
  const closeBannerFocus = useFocusRing();

  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<EventCategory | 'todas'>('todas');
  const [refreshing, setRefreshing] = useState(false);
  const [feedbackState, setFeedbackState] = useState<{ id: number; text: string } | null>(null);
  const feedback = feedbackState?.text ?? null;

  const showFeedback = (text: string) => {
    setFeedbackState({ id: Date.now(), text });
  };

  useEffect(() => {
    if (!feedbackState) return;
    const timer = setTimeout(() => {
      setFeedbackState(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [feedbackState]);

  useFocusEffect(
    useCallback(() => {
      if (isOnline()) {
        void refreshExplore();
      }
    }, [refreshExplore])
  );

  const visibleExploreEvents = useMemo(() => {
    const byKey = new Map<string, LocalEvent>();
    const myEventsByRemoteId = new Map<number, LocalEvent>();
    const myEventsById = new Map<string, LocalEvent>();

    for (const ev of events) {
      myEventsById.set(ev.id, ev);
      if (typeof ev.remoteId === 'number') {
        myEventsByRemoteId.set(ev.remoteId, ev);
      }
    }

    const isPublicActive = (ev: LocalEvent) =>
      ev.visibilidad === 'publico' &&
      (ev.estado === 'publicado' || ev.estado === 'en_curso' || ev.estado === 'suspendido');

    for (const ev of exploreEvents) {
      const localOverride =
        (typeof ev.remoteId === 'number' ? myEventsByRemoteId.get(ev.remoteId) : undefined) ??
        myEventsById.get(ev.id);
      const candidate = localOverride ?? ev;
      if (!isPublicActive(candidate)) continue;
      const key =
        typeof candidate.remoteId === 'number' ? `r:${candidate.remoteId}` : `l:${candidate.id}`;
      byKey.set(key, candidate);
    }

    for (const ev of events) {
      if (!isPublicActive(ev)) continue;
      const key = typeof ev.remoteId === 'number' ? `r:${ev.remoteId}` : `l:${ev.id}`;
      byKey.set(key, ev);
    }

    return Array.from(byKey.values()).sort(
      (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
    );
  }, [events, exploreEvents]);

  const hasFilters = Boolean(query.trim() || categoryFilter !== 'todas');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return visibleExploreEvents.filter((ev) => {
      if (categoryFilter !== 'todas' && ev.categoria !== categoryFilter) return false;
      if (q) {
        const hay = `${ev.titulo} ${ev.descripcion} ${ev.lugar ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [visibleExploreEvents, categoryFilter, query]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshExplore();
    } finally {
      setRefreshing(false);
    }
  };

  const clearFilters = () => {
    setQuery('');
    setCategoryFilter('todas');
  };

  const subtleBorderColor = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;

  const webInputStyle =
    Platform.OS === 'web'
      ? ({ outlineStyle: 'none', outlineWidth: 0 } as Record<string, unknown>)
      : undefined;

  const exploreHeader = (
    <View style={styles.headerControls}>
      <LiveRegion message={feedback} politeness="polite" />

      {!isOnline() ? (
        <LiveRegion
          message="Sin conexión. Mostrando los últimos eventos públicos guardados."
          visible
          politeness="polite"
        />
      ) : null}

      {/* Attendance Status Banner (M3 Inverse Surface) */}
      {feedback ? (
        <View
          accessibilityLiveRegion="polite"
          testID="explore-attendance-banner"
          style={[
            styles.attendanceBanner,
            {
              backgroundColor: theme.colors.inverseSurface,
              borderRadius: theme.custom.altoContraste ? 10 : 16,
            },
          ]}
        >
          <View style={styles.bannerLeft}>
            <MaterialCommunityIcons
              name="information-outline"
              size={18}
              color={theme.colors.inversePrimary}
              style={styles.bannerIcon}
              accessible={false}
              importantForAccessibility="no"
            />
            <AppText
              variant="bodyMedium"
              style={[styles.bannerText, { color: theme.colors.inverseOnSurface }]}
            >
              {feedback}
            </AppText>
          </View>
          <Pressable
            onPress={() => setFeedbackState(null)}
            accessibilityRole="button"
            accessibilityLabel={EVENT_MESSAGES.closeNoticeLabel}
            testID="explore-banner-close"
            {...closeBannerFocus.focusHandlers}
            style={({ pressed }) => [
              styles.bannerCloseButton,
              { opacity: pressed ? 0.75 : 1 },
              closeBannerFocus.focusRingStyle,
            ]}
          >
            <MaterialCommunityIcons
              name="close"
              size={18}
              color={theme.colors.inverseOnSurface}
              accessible={false}
              importantForAccessibility="no"
            />
          </Pressable>
        </View>
      ) : null}

      {/* Search Pill Input */}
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
          size={20}
          color={searchFocused ? theme.colors.primary : theme.colors.onSurfaceVariant}
          style={styles.searchIcon}
          accessible={false}
          importantForAccessibility="no"
        />
        <RNTextInput
          value={query}
          onChangeText={setQuery}
          placeholder={EVENT_MESSAGES.exploreSearchPlaceholder}
          placeholderTextColor={theme.custom.placeholderColor}
          accessibilityLabel={EVENT_MESSAGES.exploreSearchPlaceholder}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          returnKeyType="search"
          testID="explore-search-input"
          allowFontScaling
          style={[
            styles.searchInput,
            {
              color: theme.colors.onSurface,
              fontSize: theme.fonts.bodyLarge.fontSize ?? 16,
            },
            webInputStyle,
          ]}
        />
        {query ? (
          <Pressable
            onPress={() => setQuery('')}
            accessibilityRole="button"
            accessibilityLabel={A11Y_LABELS.clearSearch}
            testID="explore-search-clear"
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

      {/* Horizontal Carousel Category Filter Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.categoryCarouselOuter}
        contentContainerStyle={styles.categoryCarousel}
        accessibilityLabel="Filtrar eventos públicos por categoría"
      >
        <Pressable
          onPress={() => setCategoryFilter('todas')}
          accessibilityRole="button"
          accessibilityLabel="Todas"
          accessibilityState={{ selected: categoryFilter === 'todas' }}
          testID="explore-cat-todas"
          style={({ pressed }) => [
            styles.categoryChip,
            {
              backgroundColor:
                categoryFilter === 'todas'
                  ? theme.colors.primary
                  : pressed
                    ? theme.custom.surfaceContainerLow
                    : theme.colors.surface,
              borderColor:
                categoryFilter === 'todas' ? theme.colors.primary : subtleBorderColor,
              borderWidth:
                categoryFilter === 'todas'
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
              styles.categoryChipLabel,
              {
                color:
                  categoryFilter === 'todas'
                    ? theme.colors.onPrimary
                    : theme.colors.onSurface,
              },
            ]}
          >
            Todas
          </AppText>
        </Pressable>

        {EVENT_CATEGORIES.map((cat) => {
          const selected = categoryFilter === cat;
          const label = EVENT_MESSAGES.categoryLabels[cat];
          return (
            <Pressable
              key={cat}
              onPress={() => setCategoryFilter(cat)}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected }}
              testID={`explore-cat-${cat}`}
              style={({ pressed }) => [
                styles.categoryChip,
                {
                  backgroundColor: selected
                    ? theme.colors.primary
                    : pressed
                      ? theme.custom.surfaceContainerLow
                      : theme.colors.surface,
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
                  styles.categoryChipLabel,
                  {
                    color: selected ? theme.colors.onPrimary : theme.colors.onSurface,
                  },
                ]}
              >
                {label}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>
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
              {EVENT_MESSAGES.exploreTitle}
            </AppText>
          </View>

          <Pressable
            onPress={() => navigation.navigate('EventForm')}
            accessibilityRole="button"
            accessibilityLabel={A11Y_LABELS.newEventFab}
            testID="explore-create-event"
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
        data={filtered}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={exploreHeader}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.listContent,
          filtered.length === 0 ? styles.listContentEmpty : undefined,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            colors={[theme.colors.primary]}
            tintColor={theme.colors.primary}
          />
        }
        renderItem={({ item }) => (
          <ExploreEventCard
            event={item}
            onOpenDetail={() =>
              navigation.navigate('EventDetail', {
                eventId: item.id,
                remoteId: item.remoteId,
              })
            }
            onSelectRsvp={async (next) => {
              try {
                await setAttendance(item.id, next);
                showFeedback(
                  next === 'asistire'
                    ? EVENT_MESSAGES.rsvpConfirmed
                    : next === 'quizas'
                      ? EVENT_MESSAGES.rsvpMaybe
                      : next === 'no_asistire'
                        ? EVENT_MESSAGES.rsvpDeclined
                        : EVENT_MESSAGES.rsvpRemoved
                );
              } catch (err) {
                showFeedback(
                  err instanceof ApiError
                    ? err.message
                    : 'No se pudo actualizar tu confirmación de asistencia.'
                );
              }
            }}
          />
        )}
        ListEmptyComponent={
          hasFilters && exploreEvents.length > 0 ? (
            <EmptyState
              icon="magnify-remove-outline"
              description={EVENT_MESSAGES.emptyExploreFilteredBody}
              actionLabel={EVENT_MESSAGES.clearFilters}
              onAction={clearFilters}
            />
          ) : (
            <EmptyState
              icon="compass-outline"
              title={EVENT_MESSAGES.emptyExploreTitle}
              description={EVENT_MESSAGES.emptyExploreBody}
            />
          )
        }
      />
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
  headerControls: {
    gap: 14,
    marginBottom: 16,
  },
  attendanceBanner: {
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bannerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bannerIcon: {
    flexShrink: 0,
  },
  bannerText: {
    flex: 1,
  },
  bannerCloseButton: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    minHeight: 48,
    borderRadius: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 6,
  },
  searchIcon: {
    marginRight: 10,
  },
  searchInput: {
    flex: 1,
    minHeight: MIN_TOUCH,
    paddingVertical: 10,
    paddingRight: 8,
  },
  clearButton: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryCarouselOuter: {
    flexGrow: 0,
  },
  categoryCarousel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  categoryChip: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 14,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryChipLabel: {
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  exploreCard: {
    padding: 16,
    gap: 14,
    marginBottom: 12,
  },
  cardBody: {
    gap: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  categoryPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
  },
  categoryLabel: {
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  eventTitle: {
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  metaGroup: {
    gap: 4,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metaIcon: {
    marginRight: 6,
  },
  dateText: {
    fontVariant: ['tabular-nums'],
  },
  locationText: {
    flex: 1,
  },
  rsvpDividerSection: {
    paddingTop: 12,
  },
});
