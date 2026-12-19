/**
 * «Новое от учеников» на обзоре (plan/new/web_redesign.md, WebUI 11): до трёх свежих уведомлений
 * (непросмотренные первыми) и «Все уведомления». Пусто или не загрузилось — блока нет.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { spacing } from '@/constants';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { navigate } from '../router';
import { useLoad } from '../useLoad';
import { NotificationsData } from '../data/notifications';
import { SectionLabel } from '../ui/kit';
import { NotificationRow } from './NotificationRow';
import { latestForHome } from './notificationsLogic';

export function HomeNews() {
  const load = useLoad(() => NotificationsData.list(), []);
  const items = load.data ? latestForHome(load.data.notifications) : [];
  if (items.length === 0) return null;
  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <SectionLabel>Новое от учеников</SectionLabel>
        <Button
          variant="quiet"
          size="s"
          title="Все уведомления"
          onPress={() => navigate('/notifications')}
        />
      </View>
      <Card padding="none">
        {items.map((n, i) => (
          <NotificationRow key={n.id} item={n} divider={i > 0} />
        ))}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.xs, marginBottom: spacing.l },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
