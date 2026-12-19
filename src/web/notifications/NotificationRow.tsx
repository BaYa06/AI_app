/**
 * Строка уведомления (plan/new/web_redesign.md, WebUI 11): цветной квадрат по виду, заголовок,
 * текст, время; непросмотренная — синяя точка. Щелчок ведёт туда же, куда пуш в телефоне.
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BarChart3, Bell, CalendarClock, ClipboardCheck, Users } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { borderRadius, spacing, teachAccents } from '@/constants';
import { Text } from '@/components/common/Text';
import type { IconComponent } from '@/components/ui/types';
import { notificationTime, type TeacherNotification } from '@/services/teacherNotifications';
import { navigate } from '../router';
import { IconSquare } from '../ui/kit';
import { notificationKind, webPathForLink, type NotificationKind } from './notificationsLogic';

const LOOK: Record<NotificationKind, { icon: IconComponent; color: string }> = {
  lesson: { icon: CalendarClock, color: teachAccents.nav.today },
  homework: { icon: ClipboardCheck, color: teachAccents.nav.tests },
  week: { icon: BarChart3, color: teachAccents.nav.library },
  students: { icon: Users, color: teachAccents.nav.notifications },
  other: { icon: Bell, color: teachAccents.nav.notifications },
};

export function NotificationRow({
  item,
  divider,
}: {
  item: TeacherNotification;
  divider?: boolean;
}) {
  const colors = useThemeColors();
  const look = LOOK[notificationKind(item.type)];
  const path = webPathForLink(item.link);
  return (
    <Pressable
      disabled={!path}
      accessibilityRole={path ? 'link' : undefined}
      accessibilityLabel={`${item.seen ? '' : 'Новое. '}${item.title}. ${item.body}`}
      onPress={() => path && navigate(path)}
      style={(state) => [
        styles.row,
        divider && { borderTopWidth: 1, borderTopColor: colors.borderLight },
        !!path &&
          (state as { hovered?: boolean }).hovered && { backgroundColor: colors.surfaceVariant },
      ]}
    >
      <IconSquare icon={look.icon} color={look.color} size={32} />
      <View style={styles.body}>
        <Text variant={item.seen ? 'body' : 'label'} numberOfLines={2}>
          {item.title}
        </Text>
        {item.body ? (
          <Text variant="bodySmall" color="secondary" numberOfLines={2}>
            {item.body}
          </Text>
        ) : null}
      </View>
      <View style={styles.meta}>
        <Text variant="caption" color="secondary">
          {notificationTime(item.createdAt)}
        </Text>
        {!item.seen ? <View style={[styles.dot, { backgroundColor: colors.primary }]} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
  },
  body: { flex: 1, minWidth: 0, gap: spacing.xxs },
  meta: { alignItems: 'flex-end', gap: spacing.xs },
  dot: { width: 8, height: 8, borderRadius: borderRadius.full },
});
