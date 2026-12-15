import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from 'react-native-paper';
import { useFocusRing } from '../a11y/useFocusRing';
import { SHARE_MESSAGES } from '../constants/messages';
import { formatDateTimeCL } from '../services/dates';
import { fetchSimilarEvents, SimilarEventItem } from '../services/recommendations';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import type { LocalEvent } from '../types/Event';
import type { UserPlan } from '../types/Preferences';
import { AppText } from './AppText';

export interface SimilarEventsProps {
  event: LocalEvent;
  localPool: LocalEvent[];
  plan: UserPlan;
  onSelectEvent?: (item: SimilarEventItem) => void;
}

const SimilarEventRow: React.FC<{
  item: SimilarEventItem;
  onPress?: () => void;
}> = ({ item, onPress }) => {
  const theme = useTheme<AppTheme>();
  const { focusHandlers, focusRingStyle } = useFocusRing();
  const clickable = Boolean(onPress && (item.evento.id || item.evento.localId));
  const subtleBorderColor = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;

  return (
    <Pressable
      onPress={clickable ? onPress : undefined}
      disabled={!clickable}
      accessibilityRole={clickable ? 'button' : 'text'}
      accessibilityLabel={`${item.evento.titulo}, ${formatDateTimeCL(
        item.evento.startsAt
      )}, ${item.motivos.join(', ')}`}
      {...focusHandlers}
      style={({ pressed }) => [
        styles.itemCard,
        {
          backgroundColor:
            pressed && clickable ? theme.custom.surfaceContainerLow : theme.colors.surface,
          borderColor: subtleBorderColor,
          borderWidth: theme.custom.borderWidth,
          borderRadius: theme.custom.altoContraste ? 10 : 16,
        },
        focusRingStyle,
      ]}
    >
      <AppText
        variant="titleMedium"
        style={[styles.itemTitle, { color: theme.colors.onSurface }]}
      >
        {item.evento.titulo}
      </AppText>
      <AppText
        variant="bodySmall"
        style={[styles.itemMeta, { color: theme.colors.onSurfaceVariant }]}
      >
        {formatDateTimeCL(item.evento.startsAt)}
        {item.evento.lugar ? ` · ${item.evento.lugar}` : ''}
      </AppText>
      {item.motivos.length > 0 ? (
        <AppText variant="bodySmall" style={{ color: theme.colors.primary }}>
          {item.motivos.join(' · ')}
        </AppText>
      ) : null}
    </Pressable>
  );
};

export const SimilarEvents: React.FC<SimilarEventsProps> = ({
  event,
  localPool,
  plan,
  onSelectEvent,
}) => {
  const theme = useTheme<AppTheme>();
  const [items, setItems] = useState<SimilarEventItem[]>([]);
  const [offlineFallback, setOfflineFallback] = useState(false);

  useEffect(() => {
    let active = true;
    fetchSimilarEvents(event, localPool, plan)
      .then((res) => {
        if (!active) return;
        setItems(res.recomendaciones);
        setOfflineFallback(res.offlineFallback);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [event.id, event.remoteId, localPool.length, plan]);

  const subtleBorderColor = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;

  return (
    <View style={styles.section} accessibilityLabel={SHARE_MESSAGES.similarTitle}>
      <AppText
        variant="titleMedium"
        accessibilityRole="header"
        style={[styles.sectionTitle, { color: theme.colors.onSurface }]}
      >
        {SHARE_MESSAGES.similarTitle}
      </AppText>

      {offlineFallback ? (
        <AppText
          variant="bodySmall"
          style={{ color: theme.colors.onSurfaceVariant }}
        >
          {SHARE_MESSAGES.similarOfflineNotice}
        </AppText>
      ) : null}

      {items.length === 0 ? (
        <View
          style={[
            styles.emptyBox,
            {
              backgroundColor: theme.custom.surfaceContainerLow,
              borderColor: subtleBorderColor,
              borderWidth: theme.custom.borderWidth,
              borderRadius: theme.custom.altoContraste ? 10 : 16,
            },
          ]}
        >
          <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
            No encontramos eventos similares por ahora.
          </AppText>
        </View>
      ) : (
        <View style={styles.list}>
          {items.map((item, idx) => (
            <SimilarEventRow
              key={`${item.evento.id ?? item.evento.localId ?? idx}`}
              item={item}
              onPress={onSelectEvent ? () => onSelectEvent(item) : undefined}
            />
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  section: {
    gap: 10,
  },
  sectionTitle: {
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  list: {
    gap: 10,
  },
  itemCard: {
    minHeight: MIN_TOUCH,
    padding: 16,
    gap: 4,
  },
  itemTitle: {
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  itemMeta: {
    fontVariant: ['tabular-nums'],
  },
  emptyBox: {
    padding: 16,
  },
});
