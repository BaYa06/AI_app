/**
 * Оболочка веб-кабинета (plan/new/web_cabinet.md, Web 2; вид — plan/new/web_redesign.md, WebUI 3):
 * меню слева как в macOS — разделы с цветными квадратами (как в Настройках), курсы со своим цветом
 * по порядку (как списки в Напоминаниях), выбранный пункт — серая подложка; аккаунт внизу.
 * Содержимое — на сером фоне, блоки белые. Минимальная ширина 1024: ниже — «Открой на ноутбуке».
 */
import React, { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Bell, ClipboardCheck, Home, Laptop, Library, LogOut, Timer } from 'lucide-react-native';
import { useThemeColors } from '@/store';
import { borderRadius, breakpoints, spacing, teachAccents } from '@/constants';
import { Text } from '@/components/common/Text';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import type { IconComponent } from '@/components/ui/types';
import { navigate, usePath } from './router';
import { useCourses } from './data/CoursesContext';
import { signOut } from './auth/AuthPages';
import { useOnline } from './ui/useOnline';
import { Banner } from './ui/states';
import { Avatar, CourseIcon, IconSquare } from './ui/kit';
import { courseColor } from './theme';
import { NotificationsData, onNotificationsChanged } from './data/notifications';
import { badgeText } from './notifications/notificationsLogic';

type NavItem = { path: string; label: string; icon: IconComponent; color: string };

// Пункты добавляются по мере готовности экранов (курсы — Web 6, экзамены — Web 12, тесты — Tests 8)
const NAV: NavItem[] = [
  { path: '/', label: 'Обзор', icon: Home, color: teachAccents.nav.today },
  { path: '/library', label: 'Библиотека', icon: Library, color: teachAccents.nav.library },
  { path: '/worksheets', label: 'Тесты', icon: ClipboardCheck, color: teachAccents.nav.tests },
  { path: '/exams', label: 'Экзамены', icon: Timer, color: teachAccents.nav.exams },
  {
    path: '/notifications',
    label: 'Уведомления',
    icon: Bell,
    color: teachAccents.nav.notifications,
  },
];

/** Непросмотренные уведомления для значка: при входе, раз в 5 минут и после «просмотрено» */
function useUnseen(): number {
  const [unseen, setUnseen] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () =>
      NotificationsData.list()
        .then((r) => alive && setUnseen(r.unseen))
        .catch(() => undefined);
    load();
    const timer = setInterval(load, 5 * 60_000);
    const off = onNotificationsChanged(() => setUnseen(0));
    return () => {
      alive = false;
      clearInterval(timer);
      off();
    };
  }, []);
  return unseen;
}

function isActive(current: string, item: NavItem): boolean {
  const path = current.split('?')[0];
  return item.path === '/' ? path === '/' : path === item.path || path.startsWith(item.path + '/');
}

export function Shell({ email, children }: { email: string | null; children: React.ReactNode }) {
  const colors = useThemeColors();
  const path = usePath();
  const { width } = useWindowDimensions();
  const online = useOnline();
  const { courses, activeTests } = useCourses();
  const unseen = useUnseen();

  if (width < breakpoints.desktop) {
    return (
      <View style={[styles.narrow, { backgroundColor: colors.background }]}>
        <EmptyState
          icon={Laptop}
          title="Открой кабинет на ноутбуке"
          description="Кабинету нужен экран шире 1024 пикселей. На телефоне всё то же есть в приложении Flashly."
        />
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View
        role="navigation"
        style={[
          styles.sidebar,
          { backgroundColor: colors.surface, borderRightColor: colors.borderLight },
        ]}
      >
        <View style={styles.brand}>
          <Image
            source={{ uri: '/icons/icon-96.png' }}
            style={styles.brandIcon}
            accessibilityLabel=""
          />
          <Text variant="label" style={styles.brandName}>
            Flashly
          </Text>
          <Text variant="bodySmall" color="secondary">
            для учителей
          </Text>
        </View>

        <ScrollView style={styles.nav} contentContainerStyle={{ gap: spacing.xxs }}>
          {NAV.map((item) => {
            const active = isActive(path, item);
            return (
              <Pressable
                key={item.path}
                accessibilityRole="link"
                accessibilityState={{ selected: active }}
                onPress={() => navigate(item.path)}
                style={(state) => [
                  styles.navItem,
                  active && { backgroundColor: colors.surfaceMuted },
                  !active &&
                    (state as { hovered?: boolean }).hovered && {
                      backgroundColor: colors.surfaceVariant,
                    },
                ]}
              >
                <IconSquare icon={item.icon} color={item.color} />
                <Text
                  variant={active ? 'label' : 'bodySmall'}
                  style={{ color: colors.textPrimary }}
                >
                  {item.label}
                </Text>
                {item.path === '/notifications' && badgeText(unseen) ? (
                  <View
                    accessibilityLabel={`Новых: ${unseen}`}
                    style={[styles.badge, { backgroundColor: teachAccents.nav.notifications }]}
                  >
                    <Text variant="caption" style={{ color: colors.onPrimary }}>
                      {badgeText(unseen)}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}

          {courses && courses.length > 0 ? (
            <View style={styles.courseLabel}>
              <Text variant="caption" color="secondary" style={styles.courseLabelText}>
                Курсы
              </Text>
            </View>
          ) : null}
          {(courses ?? []).map((course, index) => {
            const active =
              path === `/courses/${course.id}` ||
              path.startsWith(`/courses/${course.id}/`) ||
              path.startsWith(`/courses/${course.id}?`);
            const live = activeTests.some((t) => t.courseId === course.id);
            return (
              <Pressable
                key={course.id}
                accessibilityRole="link"
                accessibilityState={{ selected: active }}
                accessibilityLabel={live ? `${course.title}, идёт тест` : course.title}
                onPress={() => navigate(`/courses/${course.id}`)}
                style={(state) => [
                  styles.navItem,
                  active && { backgroundColor: colors.surfaceMuted },
                  !active &&
                    (state as { hovered?: boolean }).hovered && {
                      backgroundColor: colors.surfaceVariant,
                    },
                ]}
              >
                <CourseIcon color={courseColor(index)} />
                <Text
                  variant={active ? 'label' : 'bodySmall'}
                  numberOfLines={1}
                  style={{ flex: 1, color: colors.textPrimary }}
                >
                  {course.title}
                </Text>
                {live ? <View style={[styles.dot, { backgroundColor: colors.success }]} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={[styles.account, { borderTopColor: colors.borderLight }]}>
          {email ? (
            <View style={styles.accountRow}>
              <Avatar name={email} size={24} />
              <Text variant="bodySmall" color="secondary" numberOfLines={1} style={{ flex: 1 }}>
                {email}
              </Text>
            </View>
          ) : null}
          <Button
            variant="quiet"
            tone="secondary"
            size="s"
            title="Выйти"
            icon={LogOut}
            onPress={signOut}
          />
        </View>
      </View>

      <ScrollView style={styles.main} contentContainerStyle={styles.mainContent}>
        <View style={styles.content}>
          {online ? null : (
            <View style={{ marginBottom: spacing.m }}>
              <Banner
                text="Нет интернета. Данные не обновляются, а изменения не сохранятся, пока связь не вернётся."
                tone="error"
              />
            </View>
          )}
          {children}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    marginLeft: 'auto',
    minWidth: 20,
    height: 20,
    paddingHorizontal: spacing.xs,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  root: { flex: 1, flexDirection: 'row' },
  narrow: { flex: 1, justifyContent: 'center' },
  sidebar: {
    width: 248,
    borderRightWidth: 1,
    paddingTop: spacing.m,
    paddingHorizontal: spacing.s,
    paddingBottom: spacing.s,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  brandIcon: { width: 28, height: 28, borderRadius: borderRadius.s },
  brandName: { fontSize: 16 },
  nav: { marginTop: spacing.m, gap: 2, flex: 1 },
  navItem: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingHorizontal: spacing.xs,
    borderRadius: borderRadius.s,
  },
  courseLabel: { paddingHorizontal: spacing.xs, paddingTop: spacing.m, paddingBottom: spacing.xxs },
  courseLabelText: { fontWeight: '600' },
  dot: { width: 8, height: 8, borderRadius: borderRadius.full },
  account: { borderTopWidth: 1, paddingTop: spacing.s, gap: spacing.xxs, alignItems: 'flex-start' },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'stretch',
    paddingHorizontal: spacing.xs,
  },
  main: { flex: 1 },
  mainContent: { alignItems: 'center', paddingHorizontal: 40, paddingVertical: spacing.xl },
  content: { width: '100%', maxWidth: 1200 },
});
