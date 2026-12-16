/**
 * Profile Screen
 * @description Экран профиля и настроек
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, Pressable, Alert, Platform, Linking } from 'react-native';
import { useSettingsStore, useThemeColors, useDiamondStore } from '@/store';
import {
  supabase,
  NeonService,
  Analytics,
  StreakService,
  DatabaseService,
  LibraryService,
} from '@/services';
import type { UserStats } from '@/services';
import { Text } from '@/components/common';
import { spacing, borderRadius, iconSize, alpha } from '@/constants';
import {
  Badge,
  Button,
  Card,
  ListGroup,
  ListRow,
  ProgressBar,
  Screen,
  Switch,
  toast,
  UserAvatar,
} from '@/components/ui';
import {
  User,
  BookOpen,
  GraduationCap,
  Bell,
  UserCog,
  Palette,
  Volume2,
  MessageSquare,
  ShieldCheck,
  FileText,
  Sparkles,
  ExternalLink,
  LogOut,
  UserX,
} from 'lucide-react-native';
import type { Session } from '@supabase/supabase-js';
import type { ThemeMode } from '@/types';
import { useFocusEffect } from '@react-navigation/native';
import { currentNews, loadWhatsNewState, newsHistory, unseenCount } from '@/services/whatsNew';
import { newsContext } from '@/components/whatsNew/newsContext';
import { version as APP_VERSION } from '../../package.json';
import { getLevelProgress, XP_PER_LEVEL } from '@/utils/level';
import { PRIVACY_POLICY_URL, TERMS_URL } from '@/config/legal';
import { COMMUNITY_LIBRARY_ENABLED } from '@/config/features';
import { isAppleUser, requestAppleAuthorizationCode } from '@/services/appleSignInName';
import { ensureAiConsent, hasAiConsent, setAiConsent } from '@/services/aiConsent';
import { loadSupportUnreadCount } from '@/services/feedback';
import { log } from '@/utils/logger';

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string }> = [
  { value: 'light', label: 'Светлая' },
  { value: 'dark', label: 'Тёмная' },
  { value: 'system', label: 'Авто' },
];

// ==================== MAIN SCREEN ====================

export function ProfileScreen({ navigation }: any) {
  const colors = useThemeColors();
  const themeMode = useSettingsStore((s) => s.themeMode);
  const setTheme = useSettingsStore((s) => s.setTheme);

  const [session, setSession] = useState<Session | null>(null);
  const [userNameHandle, setUserNameHandle] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [userStats, setUserStats] = useState<UserStats | null>(() =>
    StreakService.cachedUserStats()
  );
  const streak = useSettingsStore((s) => s.streakCache.currentStreak);
  const diamonds = useDiamondStore((s) => s.diamonds);
  const loadRewards = useDiamondStore((s) => s.loadRewards);
  const isTeacher = useSettingsStore((s) => s.isTeacher);
  const [deleting, setDeleting] = useState(false);
  // Непрочитанные ответы команды — бейдж у «Мои обращения»
  const [supportUnread, setSupportUnread] = useState(0);
  const [newsUnseen, setNewsUnseen] = useState(0);

  // Подтягиваем актуальную сессию Supabase
  useEffect(() => {
    let isMounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!isMounted) return;
      setSession(data.session ?? null);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (!isMounted) return;
      setSession(newSession);
    });

    return () => {
      isMounted = false;
      data.subscription.unsubscribe();
    };
  }, []);

  // Имя и статистика из БД (обновляем при каждом фокусе экрана)
  const sessionUserId = session?.user?.id;

  // «Мои публикации» — только тем, кто может публиковать в библиотеку (админам)
  const [canPublish, setCanPublish] = useState(false);
  useEffect(() => {
    if (!COMMUNITY_LIBRARY_ENABLED || !sessionUserId) {
      setCanPublish(false);
      return;
    }
    let active = true;
    LibraryService.canPublish()
      .then((v) => {
        if (active) setCanPublish(v);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [sessionUserId]);
  // Согласие на передачу данных ИИ (App Review 5.1.2(i)): даётся при первом использовании ИИ, здесь — отзыв
  const [aiConsent, setAiConsentState] = useState(hasAiConsent);
  const handleToggleAiConsent = useCallback(async (value: boolean) => {
    if (value) {
      await ensureAiConsent();
    } else {
      setAiConsent(false);
    }
    setAiConsentState(hasAiConsent());
  }, []);

  useFocusEffect(
    useCallback(() => {
      setAiConsentState(hasAiConsent());
      if (!sessionUserId) {
        setUserNameHandle(null);
        setDisplayName(null);
        return;
      }
      NeonService.getUserName(sessionUserId).then(setUserNameHandle);
      NeonService.getDisplayName(sessionUserId).then(setDisplayName);
      StreakService.fetchUserStats().then((stats) => {
        if (stats) setUserStats(stats);
      });
      loadRewards();
      loadSupportUnreadCount().then(setSupportUnread);
      setNewsUnseen(
        unseenCount(
          newsHistory(currentNews(), newsContext(isTeacher === true)),
          loadWhatsNewState()?.seen ?? []
        )
      );
    }, [sessionUserId, loadRewards, isTeacher])
  );

  const userEmail = session?.user?.email;
  const userName = useMemo(() => {
    if (displayName?.trim()) return displayName.trim();
    if (!userEmail) return 'Гость';
    return userEmail.split('@')[0];
  }, [displayName, userEmail]);

  const avatarLetter = useMemo(
    () => (userName !== 'Гость' ? userName[0].toUpperCase() : '?'),
    [userName]
  );

  // Без входа статистики нет — показываем нули, а не кэш прошлого аккаунта
  const totalCardsStudied = session ? (userStats?.total_cards_studied ?? 0) : 0;
  const { level, xpCurrent, xpPercent, xpToNext } = getLevelProgress(totalCardsStudied);

  // Logout. scope 'global' — завершить сессии и на всех остальных устройствах
  const doSignOut = useCallback(async (scope: 'local' | 'global' = 'local') => {
    try {
      Analytics.logout();
      await supabase.auth.signOut({ scope });
    } catch (e) {
      log.error('Profile', 'Logout error', e);
    }
  }, []);

  const handleLogout = useCallback(() => {
    if (Platform.OS === 'web') {
      if (window.confirm('Выйти из аккаунта?')) {
        doSignOut();
      }
      return;
    }
    Alert.alert('Выйти из аккаунта?', '', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Выйти', style: 'destructive', onPress: () => doSignOut() },
    ]);
  }, [doSignOut]);

  const handleLogoutEverywhere = useCallback(() => {
    const title = 'Выйти на всех устройствах?';
    const message = 'Сессии завершатся на всех телефонах и в браузерах, включая этот.';
    if (Platform.OS === 'web') {
      if (window.confirm(`${title}\n${message}`)) doSignOut('global');
      return;
    }
    Alert.alert(title, message, [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Выйти везде', style: 'destructive', onPress: () => doSignOut('global') },
    ]);
  }, [doSignOut]);

  // Удаление аккаунта (требование App Store): сервер удаляет данные и пользователя,
  // затем чистим устройство и выходим — App.tsx по SIGNED_OUT вернёт на экран приветствия
  const doDeleteAccount = useCallback(async () => {
    // Аккаунт через Apple: подтверждаем входом через Apple, сервер по коду отзывает токен Apple
    let appleAuthorizationCode: string | undefined;
    if (session?.user && isAppleUser(session.user)) {
      const apple = await requestAppleAuthorizationCode();
      if (apple.status === 'canceled') return;
      if (apple.status !== 'ok') {
        const msg =
          apple.status === 'unsupported'
            ? 'Аккаунт, созданный через Apple, можно удалить в приложении Flashly на iPhone.'
            : 'Не удалось подтвердить вход через Apple. Попробуй ещё раз.';
        if (Platform.OS === 'web') window.alert(msg);
        else toast.error(msg);
        return;
      }
      appleAuthorizationCode = apple.code;
    }

    setDeleting(true);
    const ok = await NeonService.deleteAccount(appleAuthorizationCode);
    if (!ok) {
      setDeleting(false);
      const msg = 'Не удалось удалить аккаунт. Проверь интернет и попробуй ещё раз.';
      if (Platform.OS === 'web') window.alert(msg);
      else toast.error(msg);
      return;
    }
    DatabaseService.clearAll();
    await doSignOut('local');
  }, [session, doSignOut]);

  const handleDeleteAccount = useCallback(() => {
    if (deleting) return;
    const title = 'Удалить аккаунт?';
    const message =
      'Будут безвозвратно удалены все твои наборы, прогресс, серия и алмазы.' +
      (isTeacher ? ' Твои курсы тоже будут удалены, и ученики потеряют к ним доступ.' : '') +
      ' Отменить это нельзя.' +
      (session?.user && isAppleUser(session.user) ? ' Для подтверждения войди через Apple.' : '');
    if (Platform.OS === 'web') {
      if (window.confirm(`${title}\n\n${message}`)) doDeleteAccount();
      return;
    }
    Alert.alert(title, message, [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Удалить', style: 'destructive', onPress: doDeleteAccount },
    ]);
  }, [deleting, isTeacher, session, doDeleteAccount]);

  return (
    <Screen contentStyle={st.content}>
      {/* ======== Header ======== */}
      <Text
        variant="h2"
        accessibilityRole="header"
        style={[st.headerTitle, { color: colors.textPrimary }]}
      >
        Профиль
      </Text>

      {/* ======== Hero Card ======== */}
      <Card style={st.heroCard}>
        {/* User Info Row */}
        <View style={st.userRow}>
          <View style={st.avatarWrap}>
            {/* Level Ring */}
            <View style={[st.avatarRing, { borderColor: alpha(colors.primary, 20) }]} />
            <UserAvatar isMe style={[st.avatar, { backgroundColor: colors.primaryFill }]}>
              <Text variant="h1" style={{ color: colors.onPrimary }}>
                {avatarLetter}
              </Text>
            </UserAvatar>
            <View
              style={[
                st.levelBadge,
                { backgroundColor: colors.primaryFill, borderColor: colors.surface },
              ]}
            >
              <Text variant="caption" style={[st.bold, { color: colors.onPrimary }]}>
                Ур. {level}
              </Text>
            </View>
          </View>
          <View style={st.userInfo}>
            <Text variant="h3" style={[st.bold, { color: colors.textPrimary }]} numberOfLines={1}>
              {userName}
            </Text>
            {userNameHandle && (
              <Text variant="bodySmall" style={[st.semibold, { color: colors.primary }]}>
                {userNameHandle}
              </Text>
            )}
            <Text variant="caption" color="secondary" numberOfLines={1}>
              {userEmail ?? 'Войди, чтобы синхронизировать'}
            </Text>
          </View>
        </View>

        {/* XP Progress */}
        <View style={st.xpSection}>
          <View style={st.xpLabelRow}>
            <Text variant="overline" color="secondary">
              Опыт
            </Text>
            <Text variant="label" style={{ color: colors.primary }}>
              {xpCurrent} / {XP_PER_LEVEL}
            </Text>
          </View>
          <ProgressBar progress={xpPercent} accessibilityLabel="Опыт до следующего уровня" />
          <Text variant="caption" color="secondary">
            {xpToNext} до уровня {level + 1} · 1 карточка = 1 очко опыта
          </Text>
        </View>

        {/* Quick Stats */}
        <View style={[st.statsRow, { borderTopColor: colors.border }]}>
          <View
            style={st.statItem}
            accessible
            accessibilityLabel={`Серия: ${session ? streak : 0}`}
          >
            <Text variant="h3" style={[st.bold, { color: colors.primary }]}>
              {session ? streak : 0}
            </Text>
            <Text variant="caption" color="secondary">
              Серия
            </Text>
          </View>
          <View
            style={[st.statItem, st.statMiddle, { borderColor: colors.border }]}
            accessible
            accessibilityLabel={`Алмазы: ${session ? diamonds : 0}`}
          >
            <Text variant="h3" style={[st.bold, { color: colors.primary }]}>
              {session ? diamonds : 0}
            </Text>
            <Text variant="caption" color="secondary">
              Алмазы
            </Text>
          </View>
          <View style={st.statItem} accessible accessibilityLabel={`Изучено: ${totalCardsStudied}`}>
            <Text variant="h3" style={[st.bold, { color: colors.primary }]}>
              {totalCardsStudied}
            </Text>
            <Text variant="caption" color="secondary">
              Изучено
            </Text>
          </View>
        </View>
      </Card>

      {/* ======== Account ======== */}
      <ListGroup title="Аккаунт" style={st.group}>
        <ListRow
          icon={User}
          title="Личные данные"
          onPress={() => navigation?.navigate('PersonalInfo')}
        />
        <ListRow
          icon={UserX}
          title="Заблокированные авторы"
          onPress={() => navigation?.navigate('BlockedAuthors')}
        />
        {COMMUNITY_LIBRARY_ENABLED && canPublish && (
          <ListRow
            icon={BookOpen}
            title="Мои публикации"
            onPress={() => navigation?.navigate('MyPublications')}
          />
        )}
      </ListGroup>

      {/* ======== Learning ======== */}
      <ListGroup title="Обучение" style={st.group}>
        <ListRow
          icon={GraduationCap}
          title="Настройки обучения"
          onPress={() => navigation?.navigate('LearningSettings')}
        />
        <ListRow
          icon={Bell}
          title="Уведомления"
          onPress={() => navigation?.navigate('NotificationSettings')}
        />
        <ListRow
          icon={UserCog}
          title="Мои данные"
          subtitle="Возраст, занятия, привычное время"
          onPress={() => navigation?.navigate('MyData')}
        />
      </ListGroup>

      {/* ======== App ======== */}
      <ListGroup title="Приложение" style={st.group}>
        <ListRow
          icon={Palette}
          title="Тема"
          right={
            <View
              style={[st.segment, { backgroundColor: colors.surfaceMuted }]}
              accessibilityRole="radiogroup"
            >
              {THEME_OPTIONS.map((opt) => {
                const active = themeMode === opt.value;
                return (
                  <Pressable
                    hitSlop={{ top: spacing.xs, bottom: spacing.xs }}
                    key={opt.value}
                    onPress={() => setTheme(opt.value)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    style={[st.segmentItem, active && { backgroundColor: colors.primaryFill }]}
                  >
                    <Text
                      variant="caption"
                      style={[st.bold, { color: active ? colors.onPrimary : colors.textSecondary }]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          }
        />
        <ListRow
          icon={Volume2}
          title="Звук и вибрация"
          onPress={() => navigation?.navigate('SoundSettings')}
        />
        <ListRow
          icon={Sparkles}
          title="Что нового"
          subtitle={newsUnseen > 0 ? 'Есть новое в приложении' : 'Что изменилось в обновлениях'}
          right={newsUnseen > 0 ? <Badge label={String(newsUnseen)} /> : undefined}
          onPress={() => navigation?.navigate('WhatsNew')}
        />
      </ListGroup>

      {/* ======== Support ======== */}
      <ListGroup title="Поддержка" style={st.group}>
        <ListRow
          icon={MessageSquare}
          title="Мои обращения"
          subtitle={supportUnread > 0 ? 'Есть ответ от команды' : 'Написать нам и наши ответы'}
          right={supportUnread > 0 ? <Badge label={String(supportUnread)} /> : undefined}
          onPress={() => navigation?.navigate('Support')}
        />
      </ListGroup>

      {/* ======== Legal ======== */}
      <ListGroup title="Правовая информация" style={st.group}>
        <ListRow
          icon={Sparkles}
          title="Данные для ИИ"
          subtitle="Фото, файлы и слова для Google Gemini"
          chevron={false}
          right={
            <Switch
              value={aiConsent}
              onValueChange={handleToggleAiConsent}
              accessibilityLabel="Передавать данные ИИ"
            />
          }
        />
        <ListRow
          icon={ShieldCheck}
          title="Политика конфиденциальности"
          chevron={false}
          right={<ExternalLink size={iconSize.xs} color={colors.textTertiary} />}
          onPress={() => Linking.openURL(PRIVACY_POLICY_URL)}
        />
        <ListRow
          icon={FileText}
          title="Условия использования"
          chevron={false}
          right={<ExternalLink size={iconSize.xs} color={colors.textTertiary} />}
          onPress={() => Linking.openURL(TERMS_URL)}
        />
      </ListGroup>

      {/* ======== Logout ======== */}
      {session && (
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [
            st.logoutBtn,
            { backgroundColor: alpha(colors.error, 10) },
            pressed && st.pressed,
          ]}
          onPress={handleLogout}
        >
          <LogOut size={iconSize.s} color={colors.errorText} />
          <Text variant="button" style={[st.noLetterSpacing, { color: colors.errorText }]}>
            Выйти
          </Text>
        </Pressable>
      )}

      {session && (
        <View style={st.accountLinks}>
          <Button
            variant="quiet"
            tone="secondary"
            size="s"
            title="Выйти на всех устройствах"
            onPress={handleLogoutEverywhere}
          />
          <Button
            variant="danger"
            size="s"
            title={deleting ? 'Удаляем аккаунт…' : 'Удалить аккаунт'}
            onPress={handleDeleteAccount}
            loading={deleting}
          />
        </View>
      )}

      {/* App Info */}
      <Text
        variant="caption"
        align="center"
        style={[st.appVersion, { color: colors.textTertiary }]}
      >
        Flashly v{APP_VERSION}
      </Text>
    </Screen>
  );
}

// ==================== СТИЛИ ====================

const st = StyleSheet.create({
  content: {
    paddingTop: spacing.m,
  },
  bold: {
    fontWeight: '700',
  },
  semibold: {
    fontWeight: '600',
  },
  noLetterSpacing: {
    letterSpacing: 0,
  },
  pressed: {
    opacity: 0.85,
  },
  headerTitle: {
    marginBottom: spacing.m,
  },
  heroCard: {
    padding: spacing.l,
    marginBottom: spacing.l,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
  },
  avatarWrap: {
    width: 80,
    height: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarRing: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: borderRadius.full,
    borderWidth: 3,
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelBadge: {
    position: 'absolute',
    bottom: -spacing.xxs,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xxs / 2,
    borderRadius: borderRadius.full,
    borderWidth: 2,
  },
  userInfo: {
    flex: 1,
    gap: spacing.xxs / 2,
  },
  xpSection: {
    marginTop: spacing.l,
    gap: spacing.xs,
  },
  xpLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    marginTop: spacing.l,
    paddingTop: spacing.m,
    borderTopWidth: 1,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statMiddle: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
  },
  group: {
    marginBottom: spacing.l,
  },
  segment: {
    flexDirection: 'row',
    borderRadius: borderRadius.m,
    padding: spacing.xxs / 2,
  },
  segmentItem: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: spacing.s,
    borderRadius: borderRadius.s,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 52,
    borderRadius: borderRadius.m,
  },
  accountLinks: {
    alignItems: 'center',
    marginTop: spacing.s,
  },
  appVersion: {
    marginTop: spacing.l,
  },
});
