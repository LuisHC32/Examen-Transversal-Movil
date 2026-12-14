import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Card, useTheme } from 'react-native-paper';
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

  return (
    <Pressable
      onPress={clickable ? onPress : undefined}
      disabled={!clickable}
      accessibilityRole={clickable ? 'button' : 'text'}
      accessibilityLabel={`${item.evento.titulo}, ${formatDateTimeCL(
        item.evento.startsAt
      )}, ${item.motivos.join(', ')}`}
      {...focusHandlers}
      style={[
        styles.row,
        {
          borderColor: theme.colors.outline,
          borderWidth: theme.custom.borderWidth,
          borderRadius: theme.roundness,
        },
        focusRingStyle,
      ]}
    >
      <AppText variant="titleSmall" style={{ color: theme.colors.onSurface }}>
        {item.evento.titulo}
      </AppText>
      <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
        {formatDateTimeCL(item.evento.startsAt)}
        {item.evento.lugar ? ` · ${item.evento.lugar}` : ''}
      </AppText>
      {item.motivos.length > 0 ? (
        <AppText variant="labelSmall" style={{ color: theme.colors.primary, marginTop: 4 }}>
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

  return (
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
        <AppText variant="titleMedium" accessibilityRole="header" style={styles.header}>
          {SHARE_MESSAGES.similarTitle}
        </AppText>

        {offlineFallback ? (
          <AppText
            variant="bodySmall"
            style={[styles.notice, { color: theme.colors.onSurfaceVariant }]}
          >
            {SHARE_MESSAGES.similarOfflineNotice}
          </AppText>
        ) : null}

        {items.length === 0 ? (
          <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
            No encontramos eventos similares por ahora.
          </AppText>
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
      </Card.Content>
    </Card>
  );
};

const styles = StyleSheet.create({
  card: { marginBottom: 14 },
  header: { marginBottom: 8 },
  notice: { marginBottom: 8 },
  list: { gap: 8 },
  row: {
    minHeight: MIN_TOUCH,
    padding: 10,
  },
});
