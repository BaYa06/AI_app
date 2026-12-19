/**
 * Уведомления (plan/new/web_redesign.md, WebUI 11): то же, что колокольчик телефона, за 30 дней —
 * уроки, задания, ученики, итоги недели. Открыли страницу — всё отмечается просмотренным
 * (точки остаются до ухода со страницы, чтобы было видно, что нового).
 */
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { Bell } from 'lucide-react-native';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { NOTIFICATIONS_EMPTY } from '@/services/teacherNotifications';
import { useLoad } from '../useLoad';
import { NotificationsData } from '../data/notifications';
import { Centered, ErrorPage, LoadingPage } from '../ui/states';
import { PageHeader } from '../ui/kit';
import { NotificationRow } from '../notifications/NotificationRow';

export function NotificationsPage() {
  const load = useLoad(() => NotificationsData.list(), []);
  const unseen = load.data?.unseen ?? 0;

  useEffect(() => {
    if (unseen > 0) NotificationsData.markSeen().catch(() => undefined);
  }, [unseen]);

  if (load.error && !load.data) return <ErrorPage error={load.error} onRetry={load.reload} />;
  if (!load.data) return <LoadingPage />;
  const list = load.data.notifications;

  return (
    <View style={{ maxWidth: 760 }}>
      <PageHeader title="Уведомления" subtitle="За последние 30 дней" />
      {list.length === 0 ? (
        <Centered>
          <EmptyState icon={Bell} title="Пока тихо" description={NOTIFICATIONS_EMPTY} />
        </Centered>
      ) : (
        <Card padding="none">
          {list.map((n, i) => (
            <NotificationRow key={n.id} item={n} divider={i > 0} />
          ))}
        </Card>
      )}
    </View>
  );
}
