/**
 * Home Screen - Новый UI
 * @description Главная страница с современным дизайном
 */
import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import {
  AppState,
  Clipboard,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput as RNTextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useOverlayInsets } from '@/hooks/useOverlayInsets';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import {
  useSetsStore,
  useStartTasksStore,
  useSettingsStore,
  useThemeColors,
  useCardsStore,
  useCoursesStore,
  useDiamondStore,
  useChallengeStore,
  isSetInCourse,
  isSetInMySets,
  useCatalogStore,
} from '@/store';
import type { ChallengeId } from '@/store';
import { CHALLENGE_IDS } from '@/store/challengeStore';
import { isStartTasksVisible } from '@/store/startTasksStore';
import type { HomeBlocks } from '@/services/analyticsEvents/navigation';
import { selectSetStats } from '@/store/cardsStore';
import { Text, DiamondReward, StreakCelebration } from '@/components/common';
import { Portal } from '@/components/common/Portal';
import { useStreakCelebrationOnHome } from './home/useStreakCelebrationOnHome';
import type { DiamondRewardRef } from '@/components/common';
import {
  StudyModeSheet,
  DEFAULT_STUDY_MODE_GAMES,
  type StudyMode,
} from '@/components/study/StudyModeSheet';
import { CoursesDrawer } from '@/components/home/CoursesDrawer';
import { TEACHER_CABINET_ENABLED, TEACHER_HOMEWORK_ENABLED } from '@/config/features';
import { useTeacherBell } from '@/components/teacher/useTeacherBell';
import { NewCourseSheet } from '@/components/teacher/NewCourseSheet';
import { CourseJoinCodeDialog } from '@/components/CourseJoinCodeDialog';
import {
  animateDrawerTo,
  clampTranslateX,
  resolveDrawerOpen,
} from '@/components/home/drawerAnimation';
import {
  useSharedValue,
  withTiming,
  withSequence,
  useAnimatedStyle,
  Easing,
  runOnJS,
} from 'react-native-reanimated';
import { spacing, iconSize, animation } from '@/constants';
import { triggerHaptic } from '@/utils/haptic';
import { pluralize } from '@/utils';
import { isModeAllowedForSets } from '@/utils/setKind';
import {
  Button,
  Skeleton,
  SkeletonCard,
  TextField,
  toast,
  useTabBarOverlayInset,
} from '@/components/ui';
import { Plus, X, Zap, Crosshair, Clock, ChevronRight } from 'lucide-react-native';
import { StreakService } from '@/services/StreakService';
import { getSession } from '@/services/auth/session';
import { NeonService, type CourseLeaderboard } from '@/services/NeonService';
import { leaderboardSeenKey, type LeaderboardSeen } from '@/screens/CourseLeaderboardScreen';
import { DatabaseService } from '@/services/DatabaseService';
import { JoinByCodeModal } from '@/components/JoinByCodeModal';
import { CenterInviteModal } from '@/components/CenterInviteModal';
import { openCenterBooks } from '@/components/study/centerSession';
import { useCenterStore } from '@/store/centerStore';
import type { DailyActivity, UserStats } from '@/services/StreakService';
import type { Card, CardSet } from '@/types';
import { isCardWaitingReview } from '@/services/SRSService';
import { StorageService, STORAGE_KEYS } from '@/services/StorageService';
import { Analytics } from '@/services/analytics';
import { currentPushOrigin, reportPushLesson } from '@/services/pushOpens';
import { getPushStatus, isPushSupported } from '@/services/pushNotifications';
import {
  loadStreakNudgeDay,
  saveStreakNudgeDay,
  shouldShowStreakNudge,
} from '@/services/pushPrompt';
import { PushStreakNudge } from '@/components/push/PushStreakNudge';
import { firstLessonStep } from '@/services/lessonFlow';
import { useLessonStore } from '@/store/lessonStore';
import { localDay } from '@/store/challengeStore';
import {
  buildLessonPlan,
  countWaitingReview,
  ensureLessonDay,
  EXTRA_NEW_STEP,
  type LessonDay,
  type LessonPlan,
} from '@/services/LessonService';
import {
  isLessonStartable,
  lessonCardContent,
  streakRiskHoursLeft,
} from '@/components/home/lessonText';
import { LessonCard } from '@/components/home/LessonCard';
import { StudentHomeworkCard } from '@/components/home/StudentHomeworkCard';
import { useHomeworkStore } from '@/store/homeworkStore';
import {
  activeHomeworkQueue,
  isWorksheet,
  moreHomeworkText,
  liveLessonElsewhere,
} from '@/services/homework';
import { startHomeworkSession } from '@/components/study/homeworkSession';
import { useHomeworkDoneRedirect } from '@/components/study/useHomeworkDoneRedirect';
import { syncWidget, checkWidgetUsage } from '@/services/WidgetService';
import type { WidgetPlanInput } from '@/services/WidgetPlanner';
import { FocusSetSheet } from '@/components/home/FocusSetSheet';
import { ChallengeTiles, type ChallengeTile } from '@/components/home/ChallengeTiles';
import { SetsSectionMenu } from '@/components/home/SetsSectionMenu';
import { AddByLinkSheet } from '@/components/share/AddByLinkSheet';
import { requestOpenShare } from '@/services/shareLinks';
import { useWhatsNewOnHome } from '@/components/whatsNew/useWhatsNewOnHome';
import { useAppUpdateOnHome } from '@/components/appUpdate/useAppUpdateOnHome';
import { WhatsNewSheet } from '@/components/whatsNew/WhatsNewSheet';

import {
  DEFAULT_SETS_SORT,
  SETS_COMPARATORS,
  SETS_SORT_OPTIONS,
  byUnitNumber,
  loadSetsSort,
  type SetsSortKey,
} from './home/setsSort';
import { CenterCourseLocked, CenterCourseNotes } from '@/components/home/CenterCourseCards';
import { centerEntryOfBook, isCenterOpen } from '@/services/centerBooks';
import { pickCardsForGame } from './home/pickCardsForGame';
import { styles } from './home/styles';
import { useCourseRemoval } from './home/useCourseRemoval';
import { useCourseInvite } from './home/useCourseInvite';
import { SetListItem } from './home/components/SetListItem';
import { SetActionSheet } from './home/components/SetActionSheet';
import { SetsSortSheet } from './home/components/SetsSortSheet';
import { InviteStudentsDialog } from './home/components/InviteStudentsDialog';
import { LeaveCourseDialog } from './home/components/LeaveCourseDialog';
import { DeleteCourseDialog } from './home/components/DeleteCourseDialog';
import { EditCourseDialog } from './home/components/EditCourseDialog';
import { StreakDialog } from './home/components/StreakDialog';
import { FreezeNoticeDialog } from './home/components/FreezeNoticeDialog';
import { useFreezeNoticeOnHome } from './home/useFreezeNoticeOnHome';
import { isFreezeNoticeSeen, pickFreezeNotice, type FreezeNotice } from '@/services/freezeNotice';
import { HomeEmptyState } from './home/components/HomeEmptyState';
import { SetsSectionHeader } from './home/components/SetsSectionHeader';
import { HomeHeader } from './home/components/HomeHeader';
import { useStartTasks } from './home/useStartTasks';
import { StartTasksStack } from '@/components/home/StartTasksStack';
import { JoinTeacherCard } from '@/components/home/JoinTeacherCard';
import { NewFeatureCard } from '@/components/home/NewFeatureCard';
import { KnownWordsRow } from '@/components/home/KnownWordsRow';
import { TeacherStartSection } from '@/components/home/TeacherStartSection';
import { createTeacherStarterCourse } from '@/services/teacherStarterCourse';
import { useTeacherStartStore, type TeacherTaskId } from '@/services/teacherStart';
import {
  MILESTONE_DAYS,
  chaptersComparison,
  countKnownWords,
  goalProgressLine,
  knownCards,
  studyDay,
} from '@/utils/knownWords';
import { ExtraLanguageCard } from '@/components/home/ExtraLanguageCard';
import { issueExtraStarterSet } from '@/services/starterSetIssue';
import { useDailyHighlight } from './home/useDailyHighlight';
import type { HighlightId } from '@/services/dailyHighlight';
import { closeJoinTeacherCard, shouldShowJoinTeacherCard } from '@/services/joinTeacherCard';
import { WidgetHowToSheet } from '@/components/widget/WidgetHowToSheet';
import { TeacherBanner } from './home/components/TeacherBanner';
import { ActiveTestBanner } from '@/components/teacher/ActiveTestBanner';
import { useActiveTests } from '@/services/activeTest';
import { TeacherLessonCard } from './home/components/TeacherLessonCard';
import { useTeacherCourseData } from './home/useTeacherCourseData';

/** «Сегодня» из ответа сервера; старый сервер полей не отдаёт — null, остаётся прежний текст */
function todayDayOf(stats: UserStats) {
  if (typeof stats.today_counted !== 'boolean') return null;
  return {
    counted: stats.today_counted,
    left: stats.today_left ?? 0,
    need: stats.today_need ?? null,
  };
}

/** Предмет «Языки» в каталоге библиотеки (database/migrations/040_library_catalog.sql) */
const LIBRARY_LANGUAGES_SLUG = 'languages';

/** Как часто перечитывать задания, пока главная открыта (Tests 84) */
const HOMEWORK_POLL_MS = 60_000;

export function HomeScreen({ navigation, route }: any) {
  const colors = useThemeColors();
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const closeSearch = useCallback(() => {
    setSearchVisible(false);
    setSearchQuery('');
  }, []);
  // Меню «···» секции «Мои наборы» (plan/done/home_redesign.md, 4.1). Следующее окно — после закрытия
  // меню: одновременно не больше одного окна (брендбук, 7.6)
  const [setsMenuVisible, setSetsMenuVisible] = useState(false);
  const openSetsMenu = useCallback(() => {
    triggerHaptic('selection');
    Analytics.homeAction('sets_menu');
    setSetsMenuVisible(true);
  }, []);
  const afterSetsMenu = useCallback((next: () => void) => {
    setSetsMenuVisible(false);
    setTimeout(next, animation.sheet);
  }, []);
  const [setsSort, setSetsSort] = useState<SetsSortKey>(loadSetsSort);
  const [sortSheetVisible, setSortSheetVisible] = useState(false);

  const selectSetsSort = useCallback((key: SetsSortKey) => {
    triggerHaptic('selection');
    setSetsSort(key);
    setSortSheetVisible(false);
    try {
      StorageService.setString(STORAGE_KEYS.HOME_SETS_SORT, key);
    } catch {}
  }, []);
  const { width: windowWidth } = useWindowDimensions();
  const insets = useOverlayInsets();
  // Контент уходит под плавающую панель вкладок iOS — последний блок должен прокручиваться выше неё
  const tabBarInset = useTabBarOverlayInset();
  const drawerWidth = useMemo(() => Math.min(windowWidth * 0.8, 320), [windowWidth]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [streakModalVisible, setStreakModalVisible] = useState(false);
  // Заморозки серии в запасе (план §3.5); null — ещё не загружено
  const [streakFreezes, setStreakFreezes] = useState<number | null>(null);
  // «Заморозка спасла серию» (plan/new/streak_freeze_display.md, Freeze 4)
  const [freezeCandidate, setFreezeCandidate] = useState<FreezeNotice | null>(null);
  // Засчитан ли сегодня и сколько ещё — по серверу (Freeze 6); null — старый сервер или нет сети
  const [todayDay, setTodayDay] = useState<{
    counted: boolean;
    left: number;
    need: 'review' | 'new' | 'any' | null;
  } | null>(null);
  const [buyingFreeze, setBuyingFreeze] = useState(false);
  // Сразу — сохранённое с прошлого раза; свежее с сервера подменит в useFocusEffect ниже
  const [todayBackendCards, setTodayBackendCards] = useState<number | null>(
    () => StreakService.cachedTodayActivity()?.cards_studied ?? null
  );
  const [weekActivity, setWeekActivity] = useState<DailyActivity[]>(
    () => StreakService.cachedWeekActivity(10) ?? []
  );
  const syncStreakFromServer = useSettingsStore((s) => s.syncStreakFromServer);
  const [courseMenuOpen, setCourseMenuOpen] = useState<string | null>(null);
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [newCourseTitle, setNewCourseTitle] = useState('');
  const [isCreatingCourse, setIsCreatingCourse] = useState(false);
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [deleteModalCourseId, setDeleteModalCourseId] = useState<string | null>(null);
  const [leaveModalCourseId, setLeaveModalCourseId] = useState<string | null>(null);
  const [leaveLoading, setLeaveLoading] = useState(false);
  // «Учить все карточки» курса в любом режиме — вход из меню «···» секции «Мои наборы» (4.1)
  const [showStudyModeModal, setShowStudyModeModal] = useState(false);
  // Размер порции — общая настройка (Профиль → Настройки обучения)
  const studyCardLimit = useSettingsStore((s) => s.settings.studyCardLimit);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const wordLimit: '10' | '20' | '30' | 'all' =
    studyCardLimit === null
      ? 'all'
      : studyCardLimit === 10 || studyCardLimit === 30
        ? (String(studyCardLimit) as '10' | '30')
        : '20';
  const setWordLimit = useCallback(
    (val: '10' | '20' | '30' | 'all') => {
      updateSettings({ studyCardLimit: val === 'all' ? null : Number(val) });
      DatabaseService.saveSettings();
    },
    [updateSettings]
  );
  const [onlyHard, setOnlyHard] = useState(false);
  const isTeacher = useSettingsStore((s) => s.isTeacher);
  // Идущий тест учителя — плашка «Вернуться» (plan/new/live_test_return.md)
  const activeTests = useActiveTests(isTeacher === true);
  const fetchIsTeacher = useSettingsStore((s) => s.fetchIsTeacher);
  const [joinByCodeVisible, setJoinByCodeVisible] = useState(false);
  // Код учебного центра из «Ввести код» (plan/new/center_books.md, Center 5)
  const [centerCode, setCenterCode] = useState<string | null>(null);
  const [addByLinkVisible, setAddByLinkVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Потянуть вниз — подтянуть изменения в курсах учителя (новые наборы, карточки, юниты),
  // а у учителя в своём курсе — ещё учеников и прогресс группы (Teacher 5)
  const [teacherRefreshTick, setTeacherRefreshTick] = useState(0);
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    setTeacherRefreshTick((t) => t + 1);
    try {
      await DatabaseService.syncStudentCourses();
    } finally {
      setRefreshing(false);
    }
  }, []);
  const inviteBaseUrl = 'https://ai-app-seven-zeta.vercel.app';
  const [setMenuTarget, setSetMenuTarget] = useState<CardSet | null>(null);
  // Меню набора: действия или список курсов для «Переместить в курс…» (та же шторка)
  const [setMenuMoving, setSetMenuMoving] = useState(false);
  const editInputRef = useRef<RNTextInput>(null);
  const newCourseInputRef = useRef<RNTextInput>(null);
  const editModalInputRef = useRef<RNTextInput>(null);

  // Diamond reward animation
  const diamondRewardRef = useRef<DiamondRewardRef>(null);
  const diamondIconRef = useRef<View>(null);
  const claimBtnRefs = useRef<Partial<Record<ChallengeId, View | null>>>({});
  const [diamondTargetPos, setDiamondTargetPos] = useState<{ x: number; y: number } | null>(null);
  const diamonds = useDiamondStore((s) => s.diamonds);
  const loadRewards = useDiamondStore((s) => s.loadRewards);
  const claimReward = useDiamondStore((s) => s.claimReward);
  const setDiamonds = useDiamondStore((s) => s.setDiamonds);
  const pendingDiamondsRef = useRef<number | null>(null);
  const [claimingReward, setClaimingReward] = useState(false);
  const challengeStatuses = useChallengeStore((s) => s.statuses);
  const claimChallenge = useChallengeStore((s) => s.claimChallenge);
  const diamondCountScale = useSharedValue(1);
  const diamondCountAnimStyle = useAnimatedStyle(() => {
    'worklet';
    return {
      transform: [{ scale: diamondCountScale.value }],
    };
  });

  const handleQuickRound = useCallback(() => {
    triggerHaptic('selection');
    Analytics.homeAction('challenge_quick');
    const allSets = useSetsStore.getState().getAllSets();
    if (allSets.length === 0) {
      toast.info('Нет наборов — сначала создай набор с карточками');
      return;
    }
    const firstSetId = allSets[0].id;

    const allCards = Object.values(useCardsStore.getState().cards);
    if (allCards.length < 4) {
      toast.info('Мало карточек — добавь хотя бы 4, чтобы играть в челлендж');
      return;
    }

    const selected = pickCardsForGame(allCards, 10);
    const dueCardIds = selected.map((c) => c.id);

    navigation.navigate('MultipleChoice', {
      setId: firstSetId,
      cardLimit: selected.length,
      dueCardIds,
      challengeMode: true,
      timeLimit: 120,
    });
  }, [navigation]);

  // «Забрать +10» — сразу (оптимистично): алмазы летят и прибавляются, сервер подтверждает в фоне.
  // Выдаёт награду только сервер: не подтвердил (нет сети/уже забрано) — откатываем экран.
  const handleChallengeClaim = useCallback(
    (id: ChallengeId) => {
      if (!claimBtnRefs.current[id] || claimingReward) return;
      setClaimingReward(true);
      const balanceBefore = useDiamondStore.getState().diamonds;
      let reverted = false;
      pendingDiamondsRef.current = balanceBefore + 10;
      claimBtnRefs.current[id]?.measureInWindow((x, y, w, h) => {
        diamondRewardRef.current?.collect({ x: x + w / 2, y: y + h / 2 });
      });
      setTimeout(() => {
        if (!reverted) claimChallenge(id);
      }, 900);

      claimReward(id).then((balance) => {
        setClaimingReward(false);
        if (balance === null) {
          reverted = true;
          pendingDiamondsRef.current = null;
          setDiamonds(balanceBefore);
          useChallengeStore.getState().revertClaim(id);
          toast.error(
            'Нет соединения. Награда не получена — попробуй ещё раз, когда появится интернет'
          );
          return;
        }
        // Точный баланс с сервера: если анимация ещё летит — применится по её окончании
        if (pendingDiamondsRef.current !== null) pendingDiamondsRef.current = balance;
        else setDiamonds(balance);
      });
    },
    [claimReward, claimingReward, claimChallenge, setDiamonds]
  );

  const STREAK_FREEZE_PRICE = 50;
  const MAX_STREAK_FREEZES = 2;
  const handleBuyStreakFreeze = useCallback(async () => {
    if (buyingFreeze) return;
    setBuyingFreeze(true);
    const result = await NeonService.buyStreakFreeze();
    setBuyingFreeze(false);
    if (!result) {
      toast.error('Нет соединения. Попробуй ещё раз');
    } else if ('error' in result) {
      toast.info(
        result.error === 'max_freezes'
          ? `Уже максимум: в запасе может быть не больше ${MAX_STREAK_FREEZES} заморозок`
          : `Не хватает алмазов: заморозка стоит ${STREAK_FREEZE_PRICE} — их дают за мини-игры`
      );
    } else {
      triggerHaptic('notificationSuccess');
      setDiamonds(result.diamonds);
      setStreakFreezes(result.streakFreezes);
    }
  }, [buyingFreeze, setDiamonds]);

  const handleSniperChallenge = useCallback(() => {
    triggerHaptic('selection');
    Analytics.homeAction('challenge_sniper');
    const allSets = useSetsStore.getState().getAllSets();
    if (allSets.length === 0) {
      toast.info('Нет наборов — сначала создай набор с карточками');
      return;
    }
    const firstSetId = allSets[0].id;

    const allCards = Object.values(useCardsStore.getState().cards);
    if (allCards.length < 4) {
      toast.info('Мало карточек — добавь хотя бы 4');
      return;
    }

    const selected = pickCardsForGame(allCards, 5);
    navigation.navigate('MultipleChoice', {
      setId: firstSetId,
      cardLimit: selected.length,
      dueCardIds: selected.map((c) => c.id),
      challengeMode: true,
      sniperMode: true,
    });
  }, [navigation]);

  const handleForgottenChallenge = useCallback(() => {
    triggerHaptic('selection');
    Analytics.homeAction('challenge_forgotten');
    const allSets = useSetsStore.getState().getAllSets();
    if (allSets.length === 0) {
      toast.info('Нет наборов — сначала создай набор с карточками');
      return;
    }
    const firstSetId = allSets[0].id;

    const now = Date.now();
    const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

    const forgottenCards = Object.values(useCardsStore.getState().cards).filter((card) => {
      const raw = (card as any).lastReviewed ?? card.updatedAt ?? 0;
      const ms = typeof raw === 'string' ? new Date(raw).getTime() : Number(raw);
      return now - ms >= SEVEN_DAYS;
    });

    if (forgottenCards.length === 0) {
      toast.success('Всё свежо! Нет забытых карточек — ты недавно всё повторил');
      return;
    }
    if (forgottenCards.length < 4) {
      toast.info('Мало карточек — нужно минимум 4 забытых карточки для игры');
      return;
    }

    // Раунд — до 10 забытых карточек (сначала те, что ждут повторения); награда только если все правильные
    const selected = pickCardsForGame(forgottenCards, 10);
    navigation.navigate('MultipleChoice', {
      setId: firstSetId,
      cardLimit: selected.length,
      dueCardIds: selected.map((c) => c.id),
      challengeMode: true,
      forgottenMode: true,
    });
  }, [navigation]);

  const handleDiamondRewardComplete = useCallback(() => {
    if (pendingDiamondsRef.current !== null) {
      setDiamonds(pendingDiamondsRef.current);
      pendingDiamondsRef.current = null;
    }
    diamondCountScale.value = withSequence(
      withTiming(1.3, { duration: 150, easing: Easing.out(Easing.back(2)) }),
      withTiming(1, { duration: 150, easing: Easing.inOut(Easing.quad) })
    );
  }, []);

  // Drawer slide — translateX это единственный источник правды для позиции панели.
  // Пишется либо жестом напрямую на UI-потоке (edge-swipe открытия здесь, drag-to-close
  // внутри CoursesDrawer), либо этим эффектом при программном открытии/закрытии (таб по
  // гамбургеру, крестик, тап по подложке, выбор курса и т.д. — все они просто меняют
  // drawerOpen как раньше, эффект ниже лишь переводит это в пружинную анимацию).
  const drawerTranslateX = useSharedValue(-drawerWidth);
  const drawerGestureStartX = useSharedValue(-drawerWidth);
  // Окна, открываемые из шторки, показываем после того, как она уехала: так они не
  // появляются поверх ещё видимой панели.
  const afterDrawerClosedRef = useRef<(() => void) | null>(null);

  // drawerOpen — куда панель едет (решение принимается сразу: по кнопке или в момент, когда
  // палец отпущен), а не где она остановилась. drawerCovering — панель на экране (открыта
  // или ещё уезжает): пока true, слой шторки ловит нажатия, а жесты главной выключены.
  // Раньше слой ловил нажатия только после остановки пружины — полсекунды после свайпа
  // меню выглядело открытым, а нажатия проходили на главную под ним.
  const [drawerCovering, setDrawerCovering] = useState(false);
  // Последняя цель анимации: эффект не перезапускает пружину, которую уже запустил жест
  const drawerTargetRef = useRef({ open: false, width: drawerWidth });

  // Пружина остановилась. Закрытая (и цель не сменилась) — слой снова пропускает нажатия.
  const handleDrawerSettled = useCallback((open: boolean) => {
    if (open || drawerTargetRef.current.open) return;
    setDrawerCovering(false);
    const fn = afterDrawerClosedRef.current;
    afterDrawerClosedRef.current = null;
    fn?.();
  }, []);

  // Жест (свайп от края или перетаскивание панели) отпущен — решение уже принято
  const handleDrawerGestureDecision = useCallback((open: boolean) => {
    drawerTargetRef.current = { ...drawerTargetRef.current, open };
    if (open) {
      afterDrawerClosedRef.current = null;
      setDrawerCovering(true);
    }
    setDrawerOpen(open);
  }, []);

  // Программное открытие/закрытие (кнопка, подложка, выбор курса…) и смена ширины панели.
  // Панель всегда смонтирована и спрятана за левым краем — тут она только едет.
  useEffect(() => {
    if (drawerOpen) {
      afterDrawerClosedRef.current = null;
      setDrawerCovering(true);
    }
    const target = drawerTargetRef.current;
    if (target.open === drawerOpen && target.width === drawerWidth) return;
    drawerTargetRef.current = { open: drawerOpen, width: drawerWidth };
    animateDrawerTo(drawerTranslateX, drawerOpen, drawerWidth, handleDrawerSettled);
  }, [drawerOpen, drawerWidth, drawerTranslateX, handleDrawerSettled]);

  const runAfterDrawerClosed = useCallback(
    (fn: () => void) => {
      if (!drawerCovering) {
        fn();
        return;
      }
      afterDrawerClosedRef.current = fn;
      setDrawerOpen(false);
    },
    [drawerCovering]
  );

  const {
    inviteModalCourseId,
    inviteCopied,
    setInviteCopied,
    inviteToken,
    inviteJoinCode,
    inviteLoading,
    inviteRegenerating,
    openInviteModal,
    closeInviteModal,
    handleRegenerateInvite,
  } = useCourseInvite({ runAfterDrawerClosed, setCourseMenuOpen });

  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  useEffect(() => {
    getSession().then((authSession) => {
      setCurrentUserId(authSession?.user?.id ?? null);
    });
  }, []);

  // Перезагружаем isTeacher при каждом возврате на Home, а не один раз за сессию —
  // роль могла поменяться (например, вручную в БД) пока приложение было свёрнуто.
  useFocusEffect(
    useCallback(() => {
      if (currentUserId) {
        fetchIsTeacher(currentUserId);
        // Баланс алмазов и забранные сегодня челленджи — из БД
        loadRewards();
      }
    }, [currentUserId, fetchIsTeacher, loadRewards])
  );

  const SWIPE_THRESHOLD = 50;
  const SWIPE_VELOCITY = 200;
  const closeStreakModal = useCallback(() => setStreakModalVisible(false), []);
  const formatDays = useCallback(
    (value: number) => `${value} ${pluralize(value, 'день', 'дня', 'дней')}`,
    []
  );

  // Fetch backend activity when modal opens
  useEffect(() => {
    let mounted = true;
    if (streakModalVisible) {
      // Загружаем активность за сегодня и за неделю
      Promise.all([
        StreakService.fetchTodayActivity(),
        StreakService.fetchWeekActivity(10),
        StreakService.fetchUserStats(),
      ])
        .then(([activity, week, stats]) => {
          if (mounted) {
            setTodayBackendCards(activity?.cards_studied ?? null);
            setWeekActivity(week);
            if (stats) {
              syncStreakFromServer({
                currentStreak: stats.current_streak,
                longestStreak: stats.longest_streak,
                lastActiveDate: stats.last_active_date,
              });
              setStreakFreezes(stats.streak_freezes);
              setTodayDay(todayDayOf(stats));
            }
          }
        })
        .catch(() => {
          if (mounted) setTodayBackendCards(null);
        });
    }
    return () => {
      mounted = false;
    };
  }, [streakModalVisible]);

  // Courses store
  const courses = useCoursesStore((s) => s.courses);
  const activeCourseId = useCoursesStore((s) => s.activeCourseId);

  // Задания учителя у ученика (plan/done/teacher_cabinet.md, Teacher 26): есть задание в этом курсе —
  // карточка задания вместо «Урока дня», набор задания в списке — янтарный с «до: …»
  const homeworkItems = useHomeworkStore((s) => s.items);
  useFocusEffect(
    useCallback(() => {
      if (!TEACHER_HOMEWORK_ENABLED || isTeacher !== false) return undefined;
      const reload = () => {
        useHomeworkStore
          .getState()
          .load()
          .catch(() => {});
      };
      reload();
      // Tests 84: новое задание (тест на уроке) появляется, не уходя с главной — при возврате в
      // приложение и раз в минуту, пока главная открыта и приложение активно
      const sub = AppState.addEventListener('change', (st) => {
        if (st === 'active') reload();
      });
      const timer = setInterval(() => {
        if (AppState.currentState === 'active') reload();
      }, HOMEWORK_POLL_MS);
      return () => {
        sub.remove();
        clearInterval(timer);
      };
    }, [isTeacher])
  );
  const courseHomework = useMemo(
    () =>
      TEACHER_HOMEWORK_ENABLED && isTeacher === false && activeCourseId
        ? homeworkItems.filter((h) => h.courseId === activeCourseId && !h.submitted)
        : [],
    [homeworkItems, isTeacher, activeCourseId]
  );
  // Тест на уроке в другом курсе — первым, даже если выбран другой курс (Tests 84)
  const liveElsewhere = useMemo(
    () =>
      TEACHER_HOMEWORK_ENABLED && isTeacher === false
        ? liveLessonElsewhere(homeworkItems, activeCourseId)
        : null,
    [homeworkItems, isTeacher, activeCourseId]
  );
  const homeworkQueue = useMemo(() => {
    const queue = activeHomeworkQueue(courseHomework);
    return liveElsewhere ? [liveElsewhere, ...queue] : queue;
  }, [courseHomework, liveElsewhere]);
  const activeHomework = homeworkQueue[0] ?? null;
  // Остальные задания — строкой под карточкой, чтобы тест не терялся за словами (Tests 23.1)
  const moreHomework = homeworkQueue[1] ?? null;
  const moreHomeworkLine = useMemo(() => moreHomeworkText(homeworkQueue.slice(1)), [homeworkQueue]);
  const homeFocused = useIsFocused();
  useHomeworkDoneRedirect(navigation, isTeacher === false && homeFocused);
  /** setId → срок ближайшего задания с этим набором */
  const homeworkDueBySet = useMemo(() => {
    const out: Record<string, string> = {};
    for (const h of [...courseHomework].sort((a, b) => Date.parse(b.dueAt) - Date.parse(a.dueAt))) {
      for (const setId of h.setIds) out[setId] = h.dueAt;
    }
    return out;
  }, [courseHomework]);
  const setActiveCourse = useCoursesStore((s) => s.setActiveCourse);

  // Курс книги учебного центра (plan/new/center_books.md, этап 7): та же главная, что у любого
  // курса; юниты — по порядку книги, доступ центра — карточки CenterCourse*
  const activeBookId = useMemo(
    () => courses.find((c) => c.id === activeCourseId)?.sourceBookId ?? null,
    [courses, activeCourseId]
  );
  const centerData = useCenterStore((s) => s.data);
  const bookEntry = useMemo(
    () => (activeBookId ? centerEntryOfBook(centerData, activeBookId) : null),
    [centerData, activeBookId]
  );
  const bookClosed = !!bookEntry && !isCenterOpen(bookEntry.center);
  const setsComparator = activeBookId ? byUnitNumber : SETS_COMPARATORS[setsSort];

  // Книга добавлена из «Библиотеки»: главная на новом курсе, боковое меню открывается само
  const openCourseId: string | undefined = route?.params?.openCourseId;
  useEffect(() => {
    if (!openCourseId) return;
    setActiveCourse(openCourseId);
    setDrawerOpen(true);
    navigation.setParams({ openCourseId: undefined });
  }, [openCourseId, setActiveCourse, navigation]);
  const createCourse = useCoursesStore((s) => s.createCourse);
  const renameCourse = useCoursesStore((s) => s.renameCourse);
  const deleteCourse = useCoursesStore((s) => s.deleteCourse);

  // Sets store
  const allSets = useSetsStore((s) => s.getAllSets());
  const courseOrder = useMemo(() => [null, ...courses.map((c) => c.id)], [courses]);
  const todayStats = useSettingsStore((s) => s.todayStats);
  const DAILY_GOAL = 10;
  const dailyGoal = DAILY_GOAL;
  const cardsLearned = todayBackendCards ?? todayStats.cardsStudied;
  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }),
    []
  );
  // Серию считает сервер (plan/new/streak_freeze_display.md): свой подсчёт по «≥ 10 карточек» —
  // только для старого сервера без streak_counted, иначе он рисовал серию из незасчитанных дней
  const computedStreak = useMemo(() => {
    if (weekActivity.some((a) => typeof a.streak_counted === 'boolean')) return 0;
    const activeDates = new Set(
      weekActivity.filter((a) => a.cards_studied >= 10).map((a) => a.local_date)
    );
    let streak = 0;
    for (let i = 0; i < 14; i++) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const key = dateFormatter.format(date);
      if (activeDates.has(key)) {
        streak += 1;
      } else {
        break;
      }
    }
    return streak;
  }, [weekActivity, dateFormatter]);
  const streakValue = Math.max(todayStats.streak, computedStreak);
  const todayGoalReached = cardsLearned >= DAILY_GOAL;
  const goalProgress = useMemo(() => {
    if (!dailyGoal) return 0;
    return Math.min(100, Math.round((cardsLearned / dailyGoal) * 100));
  }, [dailyGoal, cardsLearned]);
  const streakSupportText = useMemo(() => {
    // Сервер сказал, засчитан ли сегодня (Freeze 6): без «серия продлена», пока это не так
    if (todayDay) {
      if (todayDay.counted) return `День засчитан. Серия ${formatDays(streakValue)}`;
      const cards = `${todayDay.left} ${pluralize(todayDay.left, 'карточка', 'карточки', 'карточек')}`;
      if (todayDay.need === 'review') return `Ещё ${cards} на повторение — и день засчитан`;
      if (todayDay.need === 'new') {
        const words = `${todayDay.left} ${pluralize(todayDay.left, 'новое слово', 'новых слова', 'новых слов')}`;
        return `Ещё ${words} — и день засчитан`;
      }
      return `Ещё ${cards} — и день засчитан`;
    }
    const remaining = Math.max(dailyGoal - cardsLearned, 0);
    if (goalProgress >= 10) {
      return `Отлично! Цель на сегодня выполнена — ${cardsLearned} из ${dailyGoal}. Серия продлена!`;
    }
    if (goalProgress === 0) {
      return `Главное — не идеальность, а привычка. Открой на минуту, выучи одно слово — и ты уже впереди. Цель: ${dailyGoal}`;
    }
    if (remaining <= 3) {
      return `Осталось всего ${remaining} — ты почти у цели! Ещё чуть-чуть и серия продлена.`;
    }
    return `Хорошее начало! Осталось ${remaining} ${pluralize(remaining, 'слово', 'слова', 'слов')} до цели. Продолжай в том же духе!`;
  }, [todayDay, formatDays, streakValue, goalProgress, dailyGoal, cardsLearned]);

  // Id известных курсов: набор, чей курс пропал, показываем в «Моих наборах» (isSetInMySets)
  const courseIdSet = useMemo(() => new Set(courses.map((c) => c.id)), [courses]);

  // Фильтрация наборов по активному курсу; null — «Мои наборы», только наборы без курса
  const filteredSets = useMemo(() => {
    if (activeCourseId === null) {
      return allSets.filter((set) => isSetInMySets(set, courseIdSet));
    }
    return allSets.filter((set) => isSetInCourse(set, activeCourseId));
  }, [allSets, activeCourseId, courseIdSet]);
  // «Мои наборы» пусты, а в курсах наборы есть — подсказываем, где они (MySets 6)
  const mySetsEmptyButCourses =
    activeCourseId === null &&
    filteredSets.length === 0 &&
    allSets.some((set) => !isSetInMySets(set, courseIdSet));

  // Слова курса и ждущие повторения — для счётчиков «N ждут» у наборов и аналитики (урок — lessonPlan ниже)
  const cardsMap = useCardsStore((s) => s.cards);
  const cardsBySet = useCardsStore((s) => s.cardsBySet);
  const reviewStats = useMemo(() => {
    const now = Date.now();
    const waiting: Card[] = [];
    const all: Card[] = [];
    const waitingBySet: Record<string, number> = {};
    const seen = new Set<string>();
    for (const set of filteredSets) {
      for (const id of cardsBySet[set.id] || []) {
        const card = cardsMap[id];
        if (!card || seen.has(id)) continue;
        seen.add(id);
        all.push(card);
        if (isCardWaitingReview(card, now)) {
          waiting.push(card);
          waitingBySet[set.id] = (waitingBySet[set.id] || 0) + 1;
        }
      }
    }
    return { waiting, all, waitingBySet };
  }, [filteredSets, cardsBySet, cardsMap]);

  // Урок дня: новые слова — из наборов открытого курса в порядке списка (без учёта поиска),
  // повторение — из всех наборов: иначе слова других курсов не повторялись бы, пока курс закрыт
  const lessonNewSets = useMemo(
    () => [...filteredSets].sort(setsComparator),
    [filteredSets, setsComparator]
  );
  const lessonSets = useMemo(() => {
    const inCourse = new Set(lessonNewSets.map((set) => set.id));
    return [...lessonNewSets, ...allSets.filter((set) => !inCourse.has(set.id))];
  }, [lessonNewSets, allSets]);
  // Все слова урока — для добора теста и виджета (reviewStats — только открытый курс)
  const lessonCards = useMemo(() => {
    const seen = new Set<string>();
    const list: Card[] = [];
    for (const set of lessonSets) {
      for (const id of cardsBySet[set.id] || []) {
        const card = cardsMap[id];
        if (!card || seen.has(id)) continue;
        seen.add(id);
        list.push(card);
      }
    }
    return list;
  }, [lessonSets, cardsBySet, cardsMap]);
  const lessonDay = useLessonStore((s) => s.day);
  const lessonNewPerDay = useSettingsStore((s) => s.settings.lessonNewPerDay);
  const computeLessonPlan = useCallback(
    (stored: LessonDay | null) => {
      const now = Date.now();
      const today = localDay();
      // До снимка дня (или после полуночи) — считаем как будто день начинается сейчас
      const day =
        stored?.date === today
          ? stored
          : ensureLessonDay(
              stored,
              today,
              countWaitingReview(lessonSets, cardsBySet, cardsMap, now)
            );
      return buildLessonPlan({
        sets: lessonSets,
        newFrom: lessonNewSets,
        cardsBySet,
        cards: cardsMap,
        newPerDay: lessonNewPerDay,
        day,
        now,
      });
    },
    [lessonSets, lessonNewSets, cardsBySet, cardsMap, lessonNewPerDay]
  );
  const lessonPlan = useMemo(() => computeLessonPlan(lessonDay), [computeLessonPlan, lessonDay]);
  // Вечером при невыполненной цели — «Сохрани серию» (считается при каждой отрисовке: главная
  // перерисовывается при заходе, так вечер наступает без перезапуска)
  const streakRiskHours = streakRiskHoursLeft(new Date(), streakValue, todayGoalReached);

  // «Включи напоминания, чтобы не потерять серию» (plan/new/push_notifications.md, 1.3): серия от 3 дней,
  // пушей нет, не чаще раза в 14 дней. Только приложение — в вебе свой баннер.
  const [pushNudgePermission, setPushNudgePermission] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS === 'web' || isTeacher !== false || pushNudgePermission) return;
    let cancelled = false;
    const today = localDay();
    const lastShown = loadStreakNudgeDay();
    if (
      !shouldShowStreakNudge(lastShown, today, {
        streak: streakValue,
        permission: 'default',
        supported: true,
      })
    )
      return;
    Promise.all([isPushSupported(), getPushStatus()])
      .then(([supported, status]) => {
        if (
          cancelled ||
          !shouldShowStreakNudge(lastShown, today, {
            streak: streakValue,
            permission: status.permission,
            supported,
          })
        )
          return;
        saveStreakNudgeDay(today);
        Analytics.pushStreakNudge('shown');
        setPushNudgePermission(status.permission);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [streakValue, isTeacher, pushNudgePermission]);
  const [pushNudgeClosed, setPushNudgeClosed] = useState(false);
  const lessonContent = useMemo(
    () =>
      lessonCardContent(lessonPlan, {
        streakDays: streakValue,
        extraNewStep: EXTRA_NEW_STEP,
        streakRiskHours,
      }),
    [lessonPlan, streakValue, streakRiskHours]
  );

  // Утренний снимок дня — при заходе на главную, когда карточки уже загружены
  // (иначе снимок «0 ждут» дал бы полную квоту новых в день большого повторения)
  const lessonInputsRef = useRef({ lessonSets, cardsBySet, cardsMap });
  lessonInputsRef.current = { lessonSets, cardsBySet, cardsMap };
  const hasLessonCards = lessonCards.length > 0;
  useFocusEffect(
    useCallback(() => {
      if (!hasLessonCards) return;
      const { lessonSets: sets, cardsBySet: bySet, cardsMap: map } = lessonInputsRef.current;
      useLessonStore.getState().ensureToday(countWaitingReview(sets, bySet, map, Date.now()));
    }, [hasLessonCards])
  );

  // Книги учебного центра (plan/new/center_books.md, этап 7): доступ и полка «Другие книги» —
  // кэш сразу, свежее — с сервера
  useFocusEffect(
    useCallback(() => {
      useCenterStore.getState().refresh();
    }, [])
  );

  // Аналитика (plan/done/home_redesign.md, 0.2): что главная предлагала в момент захода — один раз за заход,
  // когда роль уже известна (до этого главная не знает, показывать ли баннер учителя)
  const [focusTick, setFocusTick] = useState(0);
  useFocusEffect(
    useCallback(() => {
      setFocusTick((t) => t + 1);
    }, [])
  );
  const loggedFocusTickRef = useRef(0);
  useEffect(() => {
    if (focusTick === 0 || loggedFocusTickRef.current === focusTick || isTeacher === null) return;
    loggedFocusTickRef.current = focusTick;
    Analytics.homeViewed({
      state:
        filteredSets.length === 0
          ? 'no_sets'
          : isTeacher
            ? 'teacher'
            : isLessonStartable(lessonPlan)
              ? 'daily_review'
              : 'study_all',
      reviewCount: reviewStats.waiting.length,
      newCount: reviewStats.all.filter((c) => (c.learningStep || 0) === 0).length,
      setsCount: filteredSets.length,
    });
    // Урок дня (6.1): что предлагала карточка — у ученика с карточками
    if (!isTeacher && lessonContent) {
      Analytics.lessonCardViewed({
        state: lessonPlan.state,
        reviewCount: lessonPlan.reviewIds.length,
        newCount: lessonPlan.newIds.length,
        streakRisk:
          streakRiskHours != null &&
          lessonContent.kind === 'start' &&
          lessonPlan.state !== 'mistakes',
      });
    }
  }, [
    focusTick,
    isTeacher,
    filteredSets.length,
    reviewStats,
    lessonPlan,
    lessonContent,
    streakRiskHours,
  ]);

  // «Урок дня» (plan/done/home_redesign.md, 1.4, 2.2): повторение + новые слова из текущего набора (LessonService)
  const startLesson = useCallback(
    (plan: LessonPlan) => {
      let reviewIds = plan.reviewIds;
      // Тесту нужно хотя бы 4 вопроса — добираем уже изученными словами, которым срок ещё не пришёл
      // (ответ раньше срока уровень не меняет и в урок не записывается). Новые слова для добора не берём:
      // правильный ответ поднял бы их на шаг 1 без показа.
      if (reviewIds.length > 0 && reviewIds.length < 4) {
        const taken = new Set([...reviewIds, ...plan.newIds]);
        const extra = pickCardsForGame(
          lessonCards.filter((c) => !taken.has(c.id) && (c.learningStep || 0) >= 1),
          4 - reviewIds.length
        );
        reviewIds = [...reviewIds, ...extra.map((c) => c.id)];
      }
      const step = firstLessonStep(
        {
          reviewIds,
          newIds: plan.newIds,
          mistakeIds: plan.mistakeIds,
          reviewCount: plan.reviewIds.length,
        },
        (id) => cardsMap[id]?.setId
      );
      if (!step) return;
      Analytics.lessonStarted({
        state: plan.state,
        reviewCount: plan.state === 'mistakes' ? plan.mistakeIds.length : plan.reviewIds.length,
        newCount: plan.newIds.length,
        minutes: plan.minutes,
        pushId: currentPushOrigin()?.pushId,
      });
      reportPushLesson('lesson_started');
      const rootNav = navigation?.getParent?.() ?? navigation;
      rootNav?.navigate(step.screen, step.params);
    },
    [navigation, lessonCards, cardsMap]
  );

  // «Сменить набор» (2.4): откуда урок берёт новые слова
  const [focusSheetVisible, setFocusSheetVisible] = useState(false);
  const openFocusSheet = useCallback(() => {
    triggerHaptic('selection');
    Analytics.homeAction('change_set');
    setFocusSheetVisible(true);
  }, []);
  const selectFocusSet = useCallback((setId: string | null) => {
    triggerHaptic('selection');
    Analytics.lessonFocusChanged(setId === null);
    useLessonStore.getState().setFocusSet(setId);
    setFocusSheetVisible(false);
  }, []);

  const handleLessonPress = useCallback(() => {
    if (!lessonContent) return;
    triggerHaptic('selection');
    if (lessonContent.kind === 'findSet') {
      Analytics.homeAction('find_set');
      navigation?.navigate('Library');
      return;
    }
    if (lessonContent.kind === 'extraNew') {
      // «Ещё 10 новых»: квота на сегодня растёт, урок из новых слов стартует сразу
      Analytics.homeAction('extra_new');
      const store = useLessonStore.getState();
      store.addExtraNew();
      startLesson(computeLessonPlan(useLessonStore.getState().day));
      return;
    }
    Analytics.homeAction('daily_review');
    startLesson(lessonPlan);
  }, [lessonContent, lessonPlan, startLesson, computeLessonPlan, navigation]);

  // На главной открыто своё окно — окна, которые открываются сами, ждут
  const homeOverlayOpen =
    searchVisible ||
    setsMenuVisible ||
    sortSheetVisible ||
    drawerOpen ||
    streakModalVisible ||
    courseMenuOpen !== null ||
    isEditModalVisible ||
    joinByCodeVisible ||
    centerCode !== null ||
    addByLinkVisible ||
    setMenuTarget !== null ||
    focusSheetVisible ||
    showStudyModeModal ||
    deleteModalCourseId !== null ||
    leaveModalCourseId !== null ||
    inviteModalCourseId !== null;

  // «Вышла новая версия» (plan/done/app_update_prompt.md, Update 4) — до «Что нового»: его эффект
  // занимает очередь первым, и «Что нового» не откроется раньше
  useAppUpdateOnHome({ ready: isTeacher !== null, blocked: homeOverlayOpen });
  // Праздник серии, который не показался на итогах занятия (services/streakCelebration.ts)
  const streakCelebration = useStreakCelebrationOnHome({ blocked: homeOverlayOpen });
  const freezeNotice = useFreezeNoticeOnHome({
    candidate: isTeacher !== null ? freezeCandidate : null,
    blocked: homeOverlayOpen,
  });

  // «Что нового» после обновления (plan/new/whats_new.md, News 3) — ждёт, пока на главной закрыты свои окна
  const whatsNew = useWhatsNewOnHome({
    navigation,
    isTeacher,
    openedFrom: route?.params?.from,
    blocked: homeOverlayOpen,
  });

  // Ссылка из виджета на экране блокировки (plan/new/widgets.md, 0.3): flashly://lesson?from=widget.
  // Тап по пушу (plan/new/push_notifications.md, 0.5) — та же ссылка с from=push.
  // Ждём, пока загрузятся карточки и станет известна роль, и запускаем урок, только если он не пройден:
  // «Ещё 10 новых» и «Найти набор» по нажатию на виджет не делаем. Параметр сбрасываем сразу,
  // чтобы следующее нажатие на виджет снова сработало, а возврат на главную урок не запускал.
  const widgetFrom = route?.params?.from;
  useEffect(() => {
    if ((widgetFrom !== 'widget' && widgetFrom !== 'push') || isTeacher === null) return;
    if (!isTeacher && !lessonContent && !hasLessonCards) return;
    navigation?.setParams?.({ from: undefined, state: undefined, family: undefined });
    if (isTeacher || lessonContent?.kind !== 'start') return;
    startLesson(lessonPlan);
  }, [widgetFrom, isTeacher, lessonContent, hasLessonCards, lessonPlan, startLesson, navigation]);

  // Виджет на экране блокировки (plan/new/widgets.md, 1.2): расписание пересчитывается при любом изменении
  // карточек, урока или серии и при каждом заходе на главную. Данные собираются в момент записи
  // (WidgetService ждёт 5 секунд), поэтому план урока считаем заново — на «сейчас», с учётом нового дня.
  const widgetInputRef = useRef<() => WidgetPlanInput | null>(() => null);
  widgetInputRef.current = () => {
    if (isTeacher === null || !hasLessonCards) return null;
    const stored = useLessonStore.getState().day;
    const { widgetSetId, widgetDirection, widgetHideAnswer } = useSettingsStore.getState().settings;
    // Набор из настроек виджета (2.3); удалён или пуст — слова как в уроке дня
    const setCards = widgetSetId
      ? (cardsBySet[widgetSetId] || []).map((id) => cardsMap[id]).filter((c): c is Card => !!c)
      : [];
    return {
      cards: lessonCards,
      poolCards: setCards.length > 0 ? setCards : undefined,
      direction: widgetDirection,
      hideAnswer: widgetHideAnswer,
      day: stored?.date === localDay() ? stored : null,
      plan: computeLessonPlan(stored),
      newPerDay: lessonNewPerDay,
      streakDays: streakValue,
      goalReached: todayGoalReached,
      now: Date.now(),
    };
  };
  const widgetSettingsKey = useSettingsStore(
    (s) => `${s.settings.widgetSetId}|${s.settings.widgetDirection}|${s.settings.widgetHideAnswer}`
  );
  useEffect(() => {
    syncWidget(() => widgetInputRef.current());
  }, [
    lessonCards,
    lessonDay,
    lessonPlan,
    lessonNewPerDay,
    streakValue,
    todayGoalReached,
    isTeacher,
    focusTick,
    widgetSettingsKey,
  ]);
  useEffect(() => {
    checkWidgetUsage();
  }, []);

  // Рейтинг курса: значок-кубок в шапке, точка — есть новости (plan/done/home_redesign.md, 3.2)
  const [leaderboard, setLeaderboard] = useState<CourseLeaderboard | null>(null);
  const [lastWeekBoard, setLastWeekBoard] = useState<CourseLeaderboard | null>(null);
  useFocusEffect(
    useCallback(() => {
      // Курс книги центра — личный, участников нет: рейтинга нет
      if (!activeCourseId || isTeacher !== false || activeBookId) {
        setLeaderboard(null);
        setLastWeekBoard(null);
        return;
      }
      let active = true;
      const isMonday = new Date().getDay() === 1;
      // Сразу — сохранённое (тизер виден без ожидания и без сети), свежее подменит
      setLeaderboard(NeonService.cachedLeaderboard(activeCourseId, 'current'));
      if (isMonday) setLastWeekBoard(NeonService.cachedLeaderboard(activeCourseId, 'previous'));
      Promise.all([
        NeonService.loadLeaderboard(activeCourseId, 'current'),
        isMonday ? NeonService.loadLeaderboard(activeCourseId, 'previous') : Promise.resolve(null),
      ]).then(([current, previous]) => {
        if (!active) return;
        if (current) setLeaderboard(current);
        if (previous) setLastWeekBoard(previous);
      });
      return () => {
        active = false;
      };
    }, [activeCourseId, isTeacher, activeBookId])
  );

  const ratingTeaser = useMemo(() => {
    if (
      !activeCourseId ||
      !leaderboard ||
      !('rows' in leaderboard) ||
      !leaderboard.enabled ||
      !leaderboard.me
    )
      return null;
    const seen =
      StorageService.getObject<LeaderboardSeen>(leaderboardSeenKey(activeCourseId)) || {};
    const word = (n: number) => {
      const m10 = n % 10,
        m100 = n % 100;
      if (m100 >= 11 && m100 <= 19) return 'очков';
      if (m10 === 1) return 'очко';
      if (m10 >= 2 && m10 <= 4) return 'очка';
      return 'очков';
    };
    // Понедельник: итоги прошлой недели, ещё не просмотренные
    if (
      lastWeekBoard &&
      'rows' in lastWeekBoard &&
      lastWeekBoard.frozen &&
      lastWeekBoard.me?.place &&
      seen.resultsWeekStart !== lastWeekBoard.weekStart
    ) {
      const mine = lastWeekBoard.rows.find((r) => r.isMe);
      return {
        badge: `#${lastWeekBoard.me.place}`,
        title: 'Итоги недели готовы',
        hint:
          mine && mine.reward > 0
            ? `Твоя награда: +${mine.reward} ${pluralize(mine.reward, 'алмаз', 'алмаза', 'алмазов')}`
            : 'Посмотри, кто победил',
        dot: true,
        week: 'previous' as const,
      };
    }
    const me = leaderboard.me;
    if (me.hidden)
      return {
        badge: '—',
        title: 'Рейтинг недели',
        hint: 'Ты скрыт из рейтинга',
        dot: false,
        week: 'current' as const,
      };
    if (me.points === 0 || me.place === null) {
      return {
        badge: '?',
        title: 'Узнай своё место',
        hint: 'Первые очки — за повторение слов',
        dot: false,
        week: 'current' as const,
      };
    }
    const lastPlace = seen.weekStart === leaderboard.weekStart ? (seen.place ?? null) : null;
    if (lastPlace && me.place > lastPlace) {
      return {
        badge: `#${me.place}`,
        title: 'Тебя обогнали',
        hint: `Было #${lastPlace} — верни место`,
        dot: true,
        week: 'current' as const,
      };
    }
    if (lastPlace && me.place < lastPlace) {
      return {
        badge: `#${me.place}`,
        title: `Ты поднялся на ${me.place}-е место`,
        hint:
          me.gapToNext != null
            ? `До ${me.place - 1}-го — ${me.gapToNext} ${word(me.gapToNext)}`
            : 'Так держать!',
        dot: true,
        week: 'current' as const,
      };
    }
    if (me.place === 1)
      return {
        badge: '#1',
        title: 'Ты лидер недели',
        hint: 'Удержишь до воскресенья?',
        dot: false,
        week: 'current' as const,
      };
    return {
      badge: `#${me.place}`,
      title:
        me.gapToNext != null
          ? `До ${me.place - 1}-го места — ${me.gapToNext} ${word(me.gapToNext)}`
          : 'Рейтинг недели',
      hint: 'Повторяй слова вовремя — это +2 за каждое',
      dot: false,
      week: 'current' as const,
    };
  }, [activeCourseId, leaderboard, lastWeekBoard]);

  // Новый набор из фото (Start 3.5): набора ещё нет, он создастся на проверке. Языки — как у
  // стартового набора или первого своего набора
  const openPhotoImport = useCallback(
    (fromSetId?: string | null) => {
      const source =
        (fromSetId ? useSetsStore.getState().getSet(fromSetId) : undefined) ?? filteredSets[0];
      navigation.navigate('ImportFiles', {
        setId: '',
        newSet: {
          languageFrom: source?.languageFrom ?? 'en',
          languageTo: source?.languageTo ?? 'ru',
        },
      });
    },
    [navigation, filteredSets]
  );

  const [courseHint, setCourseHint] = useState(false);

  // Задание «Добавь набор из библиотеки» (Start 3.8): сразу изучаемый язык и уровень A1.
  // Языка нет в библиотеке — задание не показываем (пока не знаем — тоже)
  const starterSetIdForTasks = useStartTasksStore((st) => st.starterSetId);
  const studiedLanguage =
    (starterSetIdForTasks
      ? useSetsStore.getState().getSet(starterSetIdForTasks)?.languageFrom
      : undefined) ?? filteredSets[0]?.languageFrom;
  const librarySubject = useCatalogStore((st) => st.subjects[LIBRARY_LANGUAGES_SLUG]);
  const libraryHasLanguage =
    !!studiedLanguage && !!librarySubject?.data.tracks.some((t) => t.key === studiedLanguage);
  useEffect(() => {
    if (isTeacher === false) useCatalogStore.getState().fetchSubject(LIBRARY_LANGUAGES_SLUG);
  }, [isTeacher]);
  const openLibraryForTask = useCallback(() => {
    if (studiedLanguage) {
      const all =
        StorageService.getObject<
          Record<string, { track: string | null; levels: Record<string, string> }>
        >(STORAGE_KEYS.LIBRARY_SELECTION) ?? {};
      const entry = all[LIBRARY_LANGUAGES_SLUG] ?? { track: null, levels: {} };
      all[LIBRARY_LANGUAGES_SLUG] = {
        track: studiedLanguage,
        levels: { ...entry.levels, [studiedLanguage]: entry.levels[studiedLanguage] ?? 'A1' },
      };
      StorageService.setObject(STORAGE_KEYS.LIBRARY_SELECTION, all);
    }
    navigation.navigate('LibrarySubject', { slug: LIBRARY_LANGUAGES_SLUG, title: 'Языки' });
  }, [navigation, studiedLanguage]);

  // «Подключиться к учителю» (Start 3.6): ответил «Да» на онбординге и ещё не в курсе учителя
  const [joinCardClosed, setJoinCardClosed] = useState(false);
  const showJoinTeacher =
    isTeacher === false &&
    !joinCardClosed &&
    shouldShowJoinTeacherCard(courses.some((c) => c.isStudentCourse));

  // «Начало пути» — только у ученика (plan/new/new_user_activation.md, Start 3.2)
  const playStartTaskReward = useCallback((from: { x: number; y: number }) => {
    diamondRewardRef.current?.collect(from);
  }, []);
  const startTasks = useStartTasks({
    navigation,
    enabled: isTeacher === false,
    fallbackSetId: filteredSets[0]?.id ?? null,
    onCourse: () => {
      // Боковое меню с раскрытой формой нового курса и объяснением (Start 3.7)
      setCourseHint(true);
      setDrawerOpen(true);
      setTimeout(() => setIsCreatingCourse(true), 350);
    },
    onPhoto: (starterId) => openPhotoImport(starterId),
    onLibrary: () => openLibraryForTask(),
    playReward: playStartTaskReward,
  });

  // «Новое» — одна фича в день после урока (Start 4.2)
  const daily = useDailyHighlight(isTeacher === false);
  const highlightSetId =
    lessonPlan.focusSetId ?? starterSetIdForTasks ?? filteredSets[0]?.id ?? null;
  // «Ты знаешь N слов» (Start 5.3): у ученика, когда есть хоть одно выученное слово
  const knownWords = isTeacher === false ? countKnownWords() : 0;
  const startedAtForWords = useStartTasksStore((st) => st.startedAt);
  const dayOfStudy = studyDay(startedAtForWords);
  const learningGoal = useStartTasksStore((st) => st.learningGoal);
  // На 7-й и 30-й день — сравнение с учебником, в остальные — подпись по цели (Start 5.4)
  const wordsComparison =
    (dayOfStudy !== null && MILESTONE_DAYS.includes(dayOfStudy)
      ? chaptersComparison(knownWords)
      : null) ?? (knownWords > 0 ? goalProgressLine(learningGoal, knownWords, knownCards()) : null);
  const handleHighlight = useCallback(
    (id: HighlightId) => {
      daily.dismiss(id, true);
      if (id === 'photo') openPhotoImport(starterSetIdForTasks);
      else if (id === 'widget') startTasks.openWidgetSheet();
      else if (id === 'voice') startTasks.handleStartTask('voice');
      else if (id === 'week') openLibraryForTask();
      else if (highlightSetId) {
        navigation.navigate(id === 'builder' ? 'WordBuilder' : 'ContextFill', {
          setId: highlightSetId,
        });
      }
    },
    [
      daily,
      openPhotoImport,
      starterSetIdForTasks,
      startTasks,
      openLibraryForTask,
      highlightSetId,
      navigation,
    ]
  );

  // Поиск и сортировка по текущему списку наборов
  const visibleSets = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const found = !query
      ? filteredSets
      : filteredSets.filter((set) => {
          const title = set.title?.toLowerCase() || '';
          const desc = set.description?.toLowerCase() || '';
          const tags = (set.tags || []).join(' ').toLowerCase();
          return title.includes(query) || desc.includes(query) || tags.includes(query);
        });
    return [...found].sort(setsComparator);
  }, [filteredSets, searchQuery, setsComparator]);

  const setsSortShortLabel = SETS_SORT_OPTIONS.find((o) => o.key === setsSort)?.short;

  // Получаем название активного курса для empty state
  const activeCourseTitle = useMemo(() => {
    if (activeCourseId === null) return null;
    const course = courses.find((c) => c.id === activeCourseId);
    return course?.title || 'этот курс';
  }, [activeCourseId, courses]);

  // Учитель в своём курсе (plan/done/teacher_cabinet.md, Teacher 1): в шапке название курса вместо
  // серии, алмазов и рейтинга. «Мои наборы» и чужой курс, где учитель сам ученик, — как у ученика.
  const teacherCourseTitle = useMemo(() => {
    if (!TEACHER_CABINET_ENABLED || isTeacher !== true || activeCourseId === null) return null;
    const course = courses.find((c) => c.id === activeCourseId);
    if (!course || course.isStudentCourse) return null;
    return course.title || 'Курс';
  }, [isTeacher, activeCourseId, courses]);

  // Колокольчик учителя (Teacher 49): непросмотренные уведомления; без флага этапа 4 не грузится
  const teacherBell = useTeacherBell(teacherCourseTitle !== null);

  // Ученики и прогресс группы по наборам — для карточки урока и строк наборов (Teacher 4–5)
  const teacherCourse = useTeacherCourseData(
    teacherCourseTitle !== null ? activeCourseId : null,
    teacherRefreshTick
  );

  const openLeaderboard = useCallback(
    (week: 'current' | 'previous') => {
      if (!activeCourseId) return;
      triggerHaptic('selection');
      Analytics.homeAction('rating');
      const rootNav = navigation?.getParent?.() ?? navigation;
      rootNav?.navigate('CourseLeaderboard', {
        courseId: activeCourseId,
        courseTitle: activeCourseTitle ?? undefined,
        week,
      });
    },
    [activeCourseId, activeCourseTitle, navigation]
  );

  const switchCourseByStep = useCallback(
    (step: number) => {
      if (drawerOpen || courseOrder.length === 0) return;
      const currentIndex = Math.max(
        courseOrder.findIndex((id) => id === activeCourseId),
        0
      );
      const nextIndex = (currentIndex + step + courseOrder.length) % courseOrder.length;
      setActiveCourse(courseOrder[nextIndex]);
    },
    [activeCourseId, courseOrder, drawerOpen, setActiveCourse]
  );

  // Свайп по всему экрану влево/вправо — переключение курса (не связано с drawer).
  // Отключается, пока открыт drawer, и уступает приоритет edgeOpenGesture у левого края
  // экрана (см. Gesture.Exclusive ниже) — иначе свайп вправо от самого края одновременно
  // и открывал бы панель, и листал курс.
  const courseSwitchGesture = Gesture.Pan()
    .enabled(!drawerOpen && !drawerCovering)
    .activeOffsetX([-20, 20])
    .failOffsetY([-10, 10])
    .onEnd((e) => {
      if (Math.abs(e.translationX) > SWIPE_THRESHOLD && Math.abs(e.velocityX) > SWIPE_VELOCITY) {
        if (e.translationX < 0) {
          runOnJS(switchCourseByStep)(1); // swipe left -> next course
        } else {
          runOnJS(switchCourseByStep)(-1); // swipe right -> previous course
        }
      }
    });

  // Edge-swipe открытия drawer: жест ловится только у левых ~20px экрана (hitSlop),
  // работает с любого места по вертикали. translateX двигается 1:1 с пальцем на UI-потоке —
  // ни одного React re-render за время перетаскивания.
  const EDGE_WIDTH = 20;
  const edgeOpenGesture = Gesture.Pan()
    .enabled(!drawerOpen && !drawerCovering)
    .hitSlop({ left: 0, width: EDGE_WIDTH })
    .activeOffsetX(10)
    .failOffsetY([-15, 15])
    .onBegin(() => {
      drawerGestureStartX.value = drawerTranslateX.value;
    })
    .onUpdate((e) => {
      drawerTranslateX.value = clampTranslateX(
        drawerGestureStartX.value + e.translationX,
        drawerWidth
      );
    })
    .onEnd((e) => {
      const open = resolveDrawerOpen(drawerTranslateX.value, e.velocityX, drawerWidth);
      runOnJS(handleDrawerGestureDecision)(open);
      animateDrawerTo(drawerTranslateX, open, drawerWidth, handleDrawerSettled);
    });

  const rootGesture = Gesture.Exclusive(edgeOpenGesture, courseSwitchGesture);

  // Фокус на input при создании курса
  useEffect(() => {
    if (isCreatingCourse) {
      const timer = setTimeout(() => {
        newCourseInputRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isCreatingCourse]);

  // Стиль панели вкладок задаёт только AppNavigator (шаг брендбука 1.6). Боковая панель —
  // отдельный Modal поверх всего экрана, прятать панель вкладок под ней не нужно.

  const updateSetStats = useSetsStore((s) => s.updateSetStats);
  const updateSet = useSetsStore((s) => s.updateSet);

  // Свои курсы — куда можно переложить свой набор (в курс учителя нельзя)
  const moveTargetCourses = useMemo(() => courses.filter((c) => !c.isStudentCourse), [courses]);
  const closeSetMenu = useCallback(() => {
    setSetMenuTarget(null);
    setSetMenuMoving(false);
  }, []);
  const handleMoveSet = useCallback(
    (set: CardSet, courseId: string | null) => {
      closeSetMenu();
      if ((set.courseId ?? null) === courseId) return;
      triggerHaptic('selection');
      updateSet(set.id, { courseId });
      const title = courseId ? courses.find((c) => c.id === courseId)?.title : 'Мои наборы';
      toast.success(`Набор перенесён в «${title ?? 'курс'}»`);
    },
    [closeSetMenu, updateSet, courses]
  );

  const handleToggleSetHidden = useCallback(
    async (set: CardSet) => {
      const newHidden = !set.isHiddenFromStudents;
      updateSet(set.id, { isHiddenFromStudents: newHidden });
      setSetMenuTarget(null);
      try {
        await NeonService.toggleSetHiddenFromStudents(set.id, newHidden);
      } catch {
        updateSet(set.id, { isHiddenFromStudents: !newHidden });
        toast.error('Не удалось изменить видимость набора');
      }
    },
    [updateSet]
  );

  // Обновляем статистику всех наборов из БД при фокусе на экране
  useFocusEffect(
    React.useCallback(() => {
      allSets.forEach((set) => {
        const stats = selectSetStats(set.id);
        // Карточки набора ещё не загружены — не затираем серверные счётчики нулями
        if (stats.total === 0 && set.cardCount > 0) return;
        updateSetStats(set.id, {
          cardCount: stats.total,
          newCount: stats.newCount,
          learningCount: stats.learningCount,
          youngCount: stats.youngCount,
          matureCount: stats.matureCount,
          reviewCount: stats.reviewCount,
          masteredCount: stats.masteredCount,
        });
      });
    }, [allSets.length, updateSetStats])
  );

  // Подтягиваем прогресс за сегодня + стрик из бэка при фокусе экрана
  useFocusEffect(
    React.useCallback(() => {
      let active = true;
      (async () => {
        try {
          const [activity, stats, week] = await Promise.all([
            StreakService.fetchTodayActivity(),
            StreakService.fetchUserStats(),
            StreakService.fetchWeekActivity(10),
          ]);
          if (active) {
            setTodayBackendCards(activity?.cards_studied ?? null);
            setWeekActivity(week);
            if (stats) {
              syncStreakFromServer({
                currentStreak: stats.current_streak,
                longestStreak: stats.longest_streak,
                lastActiveDate: stats.last_active_date,
              });
              setTodayDay(todayDayOf(stats));
              setFreezeCandidate(
                pickFreezeNotice({
                  todayKey: StreakService.getLocalDateKey(),
                  freezeUsed: stats.freeze_used,
                  week,
                  streak: stats.current_streak,
                  freezesLeft: stats.streak_freezes,
                  isSeen: isFreezeNoticeSeen,
                })
              );
            }
          }
        } catch {
          if (active) setTodayBackendCards(null);
        }
      })();
      return () => {
        active = false;
      };
    }, [syncStreakFromServer])
  );

  // Вычисляем карточки на сегодня (reviewCount и newCount — одно и то же значение dueCount)
  const dueCards = filteredSets.reduce((sum, set) => sum + (set.reviewCount || 0), 0);

  // Подсчет наборов в каждом курсе
  const getCourseStats = useCallback(
    (courseId: string | null) => {
      const sets = allSets.filter((s) =>
        courseId === null ? isSetInMySets(s, courseIdSet) : isSetInCourse(s, courseId)
      );
      const cards = sets.reduce((sum, s) => sum + (s.cardCount || 0), 0);
      const mastered = sets.reduce((sum, s) => sum + (s.masteredCount || 0), 0);
      const percent = cards > 0 ? Math.round((mastered / cards) * 100) : 0;
      return {
        setCount: sets.length,
        cardCount: cards,
        masteredPercent: percent,
      };
    },
    [allSets, courseIdSet]
  );

  // Раньше считалось только по 1 / 2–4: выходило «21 наборов», «22 наборов»
  const formatSetWord = useCallback(
    (count: number) => pluralize(count, 'набор', 'набора', 'наборов'),
    []
  );

  // Colбэки для CoursesDrawer — логика 1:1 перенесена из прежних инлайн-обработчиков,
  // трогать поведение не нужно, меняется только то, что оно теперь живёт в пропсах.
  const handleToggleCourseMenu = useCallback((id: string) => {
    setCourseMenuOpen((prev) => (prev === id ? null : id));
  }, []);

  const handleDismissCourseMenu = useCallback(() => setCourseMenuOpen(null), []);

  const handleSelectCourse = useCallback(
    (id: string | null) => {
      setActiveCourse(id);
      setDrawerOpen(false);
      setCourseMenuOpen(null);
    },
    [setActiveCourse]
  );

  // «Новый курс»: у учителя — окно с учебником и расписанием (plan/done/teacher_cabinet.md, Teacher 6),
  // у ученика курс — просто папка, поле ввода в шторке, как раньше
  const [newCourseSheetVisible, setNewCourseSheetVisible] = useState(false);
  const [joinCodeCourse, setJoinCodeCourse] = useState<{ id: string; title: string } | null>(null);
  const handleStartCreatingCourse = useCallback(() => {
    setCourseMenuOpen(null);
    if (TEACHER_CABINET_ENABLED && isTeacher === true) {
      runAfterDrawerClosed(() => setNewCourseSheetVisible(true));
      return;
    }
    setIsCreatingCourse(true);
  }, [isTeacher, runAfterDrawerClosed]);
  const handleNewCourseCreated = useCallback(
    (course: { id: string; title: string }) => {
      setNewCourseSheetVisible(false);
      setActiveCourse(course.id);
      // Курс создан — сразу код подключения, когда окно «Новый курс» закроется
      setTimeout(() => setJoinCodeCourse(course), animation.sheet);
    },
    [setActiveCourse]
  );

  const handleJoinByCodePress = useCallback(() => {
    setCourseMenuOpen(null);
    runAfterDrawerClosed(() => setJoinByCodeVisible(true));
  }, [runAfterDrawerClosed]);

  // Закрыть шторку: эффект выше сам доведёт панель, если она ещё не едет закрываться
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  // Шторка рисуется слоем над всем приложением — уходя с главной (переход по пушу,
  // ссылке и т.п.), закрываем её, чтобы она не осталась поверх другого экрана.
  const closeDrawerRef = useRef(closeDrawer);
  closeDrawerRef.current = closeDrawer;
  useFocusEffect(
    useCallback(() => {
      return () => closeDrawerRef.current();
    }, [])
  );

  const handleDrawerBackdropPress = useCallback(() => {
    if (courseMenuOpen) {
      setCourseMenuOpen(null);
    } else {
      setCourseMenuOpen(null);
      setEditingCourseId(null);
      setIsCreatingCourse(false);
      closeDrawer();
    }
  }, [courseMenuOpen, closeDrawer]);

  const handleDrawerRequestClose = useCallback(() => {
    setCourseMenuOpen(null);
    setEditingCourseId(null);
    setIsCreatingCourse(false);
    closeDrawer();
  }, [closeDrawer]);

  // Обработка создания нового курса
  const handleCreateCourse = useCallback(() => {
    const title = newCourseTitle.trim();
    if (!title) {
      setIsCreatingCourse(false);
      setNewCourseTitle('');
      return;
    }

    createCourse(title);
    setIsCreatingCourse(false);
    setNewCourseTitle('');
    setCourseHint(false);
    // Задание «Создай свой курс» (plan/new/new_user_activation.md, Start 3.7)
    useStartTasksStore.getState().complete('course');
  }, [newCourseTitle, createCourse]);

  const {
    deleteModalHasSets,
    deleteConfirmed,
    setDeleteConfirmed,
    deleteModalStudents,
    deleteModalMessage,
    openDeleteModal,
    closeDeleteModal,
    confirmDeleteCourse,
    openLeaveModal,
    handleLeaveCourse,
  } = useCourseRemoval({
    courses,
    allSets,
    formatSetWord,
    deleteCourse,
    runAfterDrawerClosed,
    setCourseMenuOpen,
    deleteModalCourseId,
    setDeleteModalCourseId,
    leaveModalCourseId,
    setLeaveModalCourseId,
    setLeaveLoading,
  });

  const handleStartStudyMode = useCallback(
    (mode: 'classic' | 'match' | 'multipleChoice' | 'wordBuilder' | 'audio') => {
      setShowStudyModeModal(false);

      // Collect cards across ALL sets in the active course — due-only when "Только «Не запомнил»"
      // is on, otherwise every card in the course (mirrors SetDetailScreen's getShuffledDueCardIds)
      const now = Date.now();
      const state = useCardsStore.getState();
      const allCardIds: string[] = [];
      for (const set of filteredSets) {
        const cardIds = state.cardsBySet[set.id] || [];
        for (const id of cardIds) {
          const card = state.cards[id];
          if (card && (!onlyHard || card.nextReviewDate <= now)) {
            allCardIds.push(id);
          }
        }
      }

      if (allCardIds.length === 0) return;

      // Shuffle all cards — pass ALL to dueCardIds, use cardLimit for batch size
      const shuffled = [...allCardIds].sort(() => Math.random() - 0.5);
      const dueCardIds = shuffled;
      const limit = wordLimit === 'all' ? undefined : Number(wordLimit);

      // Use the first card's setId for backward compatibility (results screen, etc.)
      const firstCard = state.cards[dueCardIds[0]];
      const setId = firstCard?.setId || filteredSets[0]?.id;
      if (!setId) return;

      const phaseId = `phase_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const totalCards = dueCardIds.length;
      const rootNav = navigation?.getParent?.() ?? navigation;

      switch (mode) {
        case 'classic':
          rootNav?.navigate('Study', {
            setId,
            mode: 'classic',
            studyAll: true,
            onlyHard,
            cardLimit: limit,
            dueCardIds,
            phaseId,
            totalPhaseCards: totalCards,
            studiedInPhase: 0,
            phaseOffset: 0,
          });
          break;
        case 'match':
          rootNav?.navigate('Match', {
            setId,
            cardLimit: limit,
            dueCardIds,
            phaseId,
            totalPhaseCards: totalCards,
            studiedInPhase: 0,
            phaseOffset: 0,
          });
          break;
        case 'multipleChoice':
          rootNav?.navigate('MultipleChoice', {
            setId,
            cardLimit: limit,
            dueCardIds,
            questionIndex: 1,
            totalQuestions: totalCards,
            phaseId,
            totalPhaseCards: totalCards,
            studiedInPhase: 0,
            phaseOffset: 0,
          });
          break;
        case 'wordBuilder':
          rootNav?.navigate('WordBuilder', {
            setId,
            cardLimit: limit,
            dueCardIds,
            phaseId,
            totalPhaseCards: totalCards,
            studiedInPhase: 0,
            phaseOffset: 0,
          });
          break;
        case 'audio':
          rootNav?.navigate('AudioLearning', {
            setId,
            cardLimit: limit,
            dueCardIds,
            phaseId,
            totalPhaseCards: totalCards,
            studiedInPhase: 0,
            phaseOffset: 0,
          });
          break;
      }
    },
    [filteredSets, navigation, wordLimit, onlyHard]
  );

  // Fill in the Blank требует одного конкретного набора (setId), а Home агрегирует карточки
  // сразу по всем наборам курса — поэтому этот режим здесь не предлагается (см. games ниже).
  // Предметные наборы (plan/new/set_kind.md): если в выборке есть хоть один, языковые режимы
  // (Собери слово, Аудио) не предлагаем и не запускаем.
  const handleSelectStudyMode = useCallback(
    (mode: StudyMode) => {
      if (mode === 'contextFill') return;
      if (!isModeAllowedForSets(mode, filteredSets)) return;
      handleStartStudyMode(mode);
    },
    [handleStartStudyMode, filteredSets]
  );

  const homeStudyModeGames = useMemo(
    () =>
      DEFAULT_STUDY_MODE_GAMES.filter(
        (game) => game.mode !== 'contextFill' && isModeAllowedForSets(game.mode, filteredSets)
      ),
    [filteredSets]
  );

  const saveCourseTitle = useCallback(
    (courseId: string) => {
      const title = editingTitle.trim();
      if (title) {
        renameCourse(courseId, title);
      }
      setEditingCourseId(null);
      setEditingTitle('');
      setIsEditModalVisible(false);
    },
    [editingTitle, renameCourse]
  );

  const cancelCourseEdit = useCallback(() => {
    setEditingCourseId(null);
    setEditingTitle('');
    setIsEditModalVisible(false);
  }, []);

  // Открытие модального окна редактирования
  const openEditModal = useCallback(
    (courseId: string, currentTitle: string) => {
      setEditingCourseId(courseId);
      setEditingTitle(currentTitle);
      setCourseMenuOpen(null);
      runAfterDrawerClosed(() => setIsEditModalVisible(true));
    },
    [runAfterDrawerClosed]
  );

  // Баннер учителя — вход в курс (ученики, приглашения, тесты, «Учебники курса»). Показывается и
  // когда в курсе ещё нет наборов: иначе в новом пустом курсе до него было не добраться.
  // Учитель в своём курсе — карточка урока (plan/done/teacher_cabinet.md, Teacher 2); в «Мои наборы»
  // и без курсов — прежний баннер.
  // Первые шаги учителя (plan/new/new_user_activation.md, Start 6.1, 6.3)
  const firstOwnCourse = courses.find((c) => !c.isStudentCourse) ?? null;
  const handleTeacherTask = useCallback(
    (task: TeacherTaskId) => {
      if (task === 'demo') {
        navigation.navigate('TeacherDemoTest');
        return;
      }
      if (!firstOwnCourse) return;
      const params = { courseId: firstOwnCourse.id, courseTitle: firstOwnCourse.title };
      if (task === 'invite') openInviteModal(firstOwnCourse.id);
      // Живой тест = экзамен с оценкой (plan/new/live_exam.md)
      else if (task === 'test') navigation.navigate('ExamSetup', params);
      else if (task === 'stats') navigation.navigate('TeacherCourseStats', params);
    },
    [navigation, firstOwnCourse, openInviteModal]
  );
  const handleCreateStarterCourse = useCallback(async () => {
    const { subject, nativeLanguage, targetLanguage } = useTeacherStartStore.getState();
    const course = await createTeacherStarterCourse({ subject, nativeLanguage, targetLanguage });
    if (!course) {
      toast.error('Не получилось создать курс — проверь интернет и попробуй ещё раз');
      return;
    }
    useCoursesStore.getState().setActiveCourse(course.id);
    toast.success('Курс готов — можно приглашать учеников и запускать тест');
  }, []);
  const teacherStart = (
    <View style={styles.startTasks}>
      <TeacherStartSection
        hasCourse={!!firstOwnCourse}
        onCreateStarterCourse={handleCreateStarterCourse}
        onAction={handleTeacherTask}
      />
    </View>
  );

  const teacherBannerCard =
    teacherCourseTitle !== null && activeCourseId !== null ? (
      <TeacherLessonCard
        colors={colors}
        courseId={activeCourseId}
        courseTitle={teacherCourseTitle}
        navigation={navigation}
        courseMembers={teacherCourse.members}
      />
    ) : (
      <TeacherBanner
        colors={colors}
        activeCourseId={activeCourseId}
        courses={courses}
        navigation={navigation}
      />
    );
  const teacherBanner = (
    <>
      <ActiveTestBanner tests={activeTests} navigation={navigation} place="home" />
      {teacherStart}
      {teacherBannerCard}
    </>
  );

  // Карточка ежедневного челленджа: играть → "Забрать" 10 алмазов → "Получено" до завтра
  // Мини-игра: «Играть» → «Выполнено, забрать +10» → «Получено, снова завтра»
  const hoursUntilTomorrow = (() => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return Math.max(1, Math.ceil((midnight.getTime() - now.getTime()) / 3_600_000));
  })();
  // Замеры главной (19.12.2026, разбор «что убрать»): какие блоки ученик видел и докуда листал.
  // Значения — в ref, чтобы событие через 1,5 с после захода взяло уже загруженное.
  const studentHomeShown = isTeacher === false && (filteredSets.length > 0 || bookClosed);
  const homeBlocksRef = useRef<HomeBlocks | null>(null);
  homeBlocksRef.current = studentHomeShown
    ? {
        inCourse: courses.some((c) => c.isStudentCourse),
        homework: !!activeHomework,
        lesson: !activeHomework && !!lessonContent && !bookClosed,
        pushNudge: !!pushNudgePermission && !pushNudgeClosed,
        knownWords: knownWords > 0,
        newFeature: !!daily.highlight,
        extraLanguage: !!daily.extraLanguage,
        joinTeacher: showJoinTeacher,
        startTasks: isStartTasksVisible(useStartTasksStore.getState()),
        challenges: true,
        gamesDoneToday: CHALLENGE_IDS.filter((id) => challengeStatuses[id] !== 'pending').length,
        setsCount: filteredSets.length,
      }
    : null;
  useEffect(() => {
    if (focusTick === 0) return;
    const timer = setTimeout(() => {
      if (homeBlocksRef.current) Analytics.homeBlocks(homeBlocksRef.current);
    }, 1500);
    return () => clearTimeout(timer);
  }, [focusTick]);
  const scrollDepth = useRef({ viewport: 0, content: 0, maxBottom: 0, challengesY: -1, setsY: -1 });
  const trackScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    const d = scrollDepth.current;
    d.viewport = layoutMeasurement.height;
    d.content = contentSize.height;
    d.maxBottom = Math.max(d.maxBottom, contentOffset.y + layoutMeasurement.height);
  }, []);
  const studentHomeRef = useRef(false);
  studentHomeRef.current = studentHomeShown;
  useFocusEffect(
    useCallback(() => {
      const startedAt = Date.now();
      scrollDepth.current.maxBottom = scrollDepth.current.viewport;
      return () => {
        if (!studentHomeRef.current) return;
        const d = scrollDepth.current;
        const bottom = Math.max(d.maxBottom, d.viewport);
        Analytics.homeLeft({
          seconds: Math.round((Date.now() - startedAt) / 1000),
          maxScrollPct: d.content > 0 ? Math.min(100, Math.round((bottom / d.content) * 100)) : 100,
          // «Увидел» — показалась хотя бы верхняя часть блока (40 px)
          sawChallenges: d.challengesY >= 0 && d.challengesY + 40 <= bottom,
          sawSets: d.setsY >= 0 && d.setsY + 40 <= bottom,
        });
      };
    }, [])
  );

  // Мини-игры «Разминка» (plan/done/home_redesign.md, 3.1): плитки — ChallengeTiles
  const challengeTiles: ChallengeTile[] = [
    {
      id: 'quick_round',
      title: 'Быстрый раунд',
      badge: '2 минуты',
      icon: Zap,
      accent: colors.gameViolet,
      onPlay: handleQuickRound,
    },
    {
      id: 'sniper',
      title: 'Снайпер',
      badge: '5 подряд',
      icon: Crosshair,
      accent: colors.gameRose,
      onPlay: handleSniperChallenge,
    },
    {
      id: 'forgotten',
      title: 'Вспомни забытое',
      badge: '7+ дней',
      icon: Clock,
      accent: colors.gameTeal,
      onPlay: handleForgottenChallenge,
    },
  ];
  const setClaimRef = useCallback((id: ChallengeId, el: View | null) => {
    claimBtnRefs.current[id] = el;
  }, []);

  // Кнопки закрытия окон — одна и та же «тихая» кнопка-иконка
  const closeButton = (onPress: () => void, disabled?: boolean) => (
    <Button
      variant="icon"
      icon={X}
      background="none"
      iconSize={iconSize.s}
      iconColor={colors.textSecondary}
      accessibilityLabel="Закрыть"
      onPress={onPress}
      disabled={disabled}
    />
  );

  const copyToClipboard = (text: string) => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
    } else {
      Clipboard.setString(text);
    }
  };

  const leaveModalCourseTitle = courses.find((c) => c.id === leaveModalCourseId)?.title ?? '';

  return (
    <GestureDetector gesture={rootGesture}>
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        {/* Header */}
        <HomeHeader
          colors={colors}
          setDrawerOpen={setDrawerOpen}
          setStreakModalVisible={setStreakModalVisible}
          todayGoalReached={todayGoalReached}
          formatDays={formatDays}
          streakValue={streakValue}
          diamondIconRef={diamondIconRef}
          setDiamondTargetPos={setDiamondTargetPos}
          diamonds={diamonds}
          diamondCountAnimStyle={diamondCountAnimStyle}
          ratingTeaser={ratingTeaser}
          openLeaderboard={openLeaderboard}
          teacherCourseTitle={teacherCourseTitle}
          teacherBell={
            teacherBell.enabled
              ? {
                  unseen: teacherBell.unseen,
                  onPress: () =>
                    (navigation?.getParent?.() ?? navigation)?.navigate('TeacherNotifications'),
                }
              : null
          }
        />

        <View style={styles.body}>
          <ScrollView
            style={styles.content}
            contentContainerStyle={[
              styles.scrollContent,
              tabBarInset > 0 && { paddingBottom: tabBarInset + spacing.m },
            ]}
            showsVerticalScrollIndicator={false}
            bounces
            onScroll={trackScroll}
            scrollEventThrottle={250}
            onLayout={(e) => {
              scrollDepth.current.viewport = e.nativeEvent.layout.height;
              scrollDepth.current.maxBottom = Math.max(
                scrollDepth.current.maxBottom,
                e.nativeEvent.layout.height
              );
            }}
            onContentSizeChange={(_w, h) => {
              scrollDepth.current.content = h;
            }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={handleRefresh}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            }
          >
            {/* Курс книги центра без доступа: наборы закрыты, вместо пустого курса — «Ввести новый код» */}
            {bookEntry && bookClosed && isTeacher === false && (
              <CenterCourseLocked
                center={bookEntry.center}
                bookTitle={bookEntry.book.title}
                onEnterCode={() => setJoinByCodeVisible(true)}
                style={styles.lessonCard}
              />
            )}
            {filteredSets.length === 0 && !bookClosed ? (
              <HomeEmptyState
                colors={colors}
                teacherBanner={teacherBanner}
                isTeacher={isTeacher}
                hasLessonCards={hasLessonCards}
                lessonContent={lessonContent}
                handleLessonPress={handleLessonPress}
                openFocusSheet={openFocusSheet}
                mySetsEmptyButCourses={mySetsEmptyButCourses}
                setDrawerOpen={setDrawerOpen}
                setJoinByCodeVisible={setJoinByCodeVisible}
                navigation={navigation}
              />
            ) : (
              <>
                {isTeacher === null ? (
                  // Роль ещё не известна (первый вход) — заготовка урока и «Разминки», чтобы блоки не появлялись из ниоткуда
                  <View accessibilityLabel="Загрузка" accessibilityRole="progressbar">
                    <SkeletonCard height={156} style={styles.lessonCard} />
                    <View style={[styles.challengesSection, styles.skeletonTiles]}>
                      <Skeleton width={80} height={12} />
                      <View style={styles.skeletonTilesRow}>
                        {[0, 1, 2].map((i) => (
                          <SkeletonCard key={i} height={148} style={styles.flex1} />
                        ))}
                      </View>
                    </View>
                  </View>
                ) : isTeacher ? (
                  teacherBanner
                ) : (
                  <>
                    {/* Урок дня — единственное главное действие главной (plan/done/home_redesign.md, 2.2) */}
                    {activeHomework ? (
                      <StudentHomeworkCard
                        homework={activeHomework}
                        onOpen={() => {
                          Analytics.homeAction('homework_open');
                          navigation.navigate('StudentHomework', { homeworkId: activeHomework.id });
                        }}
                        onContinue={() => {
                          Analytics.homeAction('homework_continue');
                          if (isWorksheet(activeHomework)) {
                            navigation.navigate('StudentHomework', {
                              homeworkId: activeHomework.id,
                            });
                          } else {
                            startHomeworkSession(navigation, activeHomework);
                          }
                        }}
                        style={styles.lessonCard}
                      />
                    ) : null}
                    {activeHomework && moreHomework && moreHomeworkLine ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={moreHomeworkLine}
                        onPress={() => {
                          Analytics.homeAction('homework_more');
                          navigation.navigate('StudentHomework', { homeworkId: moreHomework.id });
                        }}
                        style={({ pressed }) => [styles.moreHomework, pressed && { opacity: 0.6 }]}
                      >
                        <Text
                          variant="bodySmall"
                          color="secondary"
                          numberOfLines={2}
                          style={{ flex: 1 }}
                        >
                          {moreHomeworkLine}
                        </Text>
                        <ChevronRight size={16} color={colors.textSecondary} />
                      </Pressable>
                    ) : null}
                    {activeHomework
                      ? null
                      : lessonContent &&
                        !bookClosed && (
                          <LessonCard
                            content={lessonContent}
                            onPress={handleLessonPress}
                            onSecondaryPress={openFocusSheet}
                            style={styles.lessonCard}
                          />
                        )}
                    {bookEntry && !bookClosed && (
                      <CenterCourseNotes
                        center={bookEntry.center}
                        onEnterCode={() => setJoinByCodeVisible(true)}
                        onOpenLibrary={() => navigation.navigate('Library')}
                        style={styles.startTasks}
                      />
                    )}
                    {pushNudgePermission && !pushNudgeClosed && (
                      <View style={styles.pushNudge}>
                        <PushStreakNudge
                          permission={pushNudgePermission}
                          onClose={() => {
                            Analytics.homeAction('push_nudge_close');
                            setPushNudgeClosed(true);
                          }}
                        />
                      </View>
                    )}
                    {knownWords > 0 && (
                      <View style={styles.startTasks}>
                        <KnownWordsRow words={knownWords} comparison={wordsComparison} />
                      </View>
                    )}
                    {daily.highlight && (
                      <View style={styles.startTasks}>
                        <NewFeatureCard
                          id={daily.highlight.id}
                          knownWords={knownWords}
                          onAction={() => daily.highlight && handleHighlight(daily.highlight.id)}
                          onClose={() =>
                            daily.highlight && daily.dismiss(daily.highlight.id, false)
                          }
                        />
                      </View>
                    )}
                    {daily.extraLanguage && (
                      <View style={styles.startTasks}>
                        <ExtraLanguageCard
                          language={daily.extraLanguage}
                          onAdd={async () => {
                            const language = daily.extraLanguage;
                            const starter = starterSetIdForTasks
                              ? useSetsStore.getState().getSet(starterSetIdForTasks)
                              : undefined;
                            if (!language || !currentUserId) return;
                            Analytics.momentHintTapped('extra_language');
                            const created = await issueExtraStarterSet({
                              userId: currentUserId,
                              nativeLanguage: starter?.languageTo ?? 'ru',
                              language,
                            });
                            daily.dismissLanguage(language);
                            if (created) {
                              useStartTasksStore.getState().load();
                              toast.success('Набор «Первые слова» добавлен');
                            } else {
                              toast.error('Не получилось добавить набор — попробуй позже');
                            }
                          }}
                          onClose={() =>
                            daily.extraLanguage && daily.dismissLanguage(daily.extraLanguage)
                          }
                        />
                      </View>
                    )}
                    {showJoinTeacher && (
                      <View style={styles.startTasks}>
                        <JoinTeacherCard
                          onJoin={() => {
                            Analytics.homeAction('join_teacher_card');
                            setJoinByCodeVisible(true);
                          }}
                          onClose={() => {
                            Analytics.homeAction('join_teacher_close');
                            closeJoinTeacherCard();
                            setJoinCardClosed(true);
                          }}
                        />
                      </View>
                    )}
                    {isTeacher === false && (
                      <View ref={startTasks.stackRef} collapsable={false} style={styles.startTasks}>
                        <StartTasksStack
                          hidden={libraryHasLanguage ? [] : ['library']}
                          onAction={startTasks.handleStartTask}
                        />
                      </View>
                    )}
                    {/* Challenges Section */}
                    <View
                      style={styles.challengesSection}
                      onLayout={(e) => {
                        scrollDepth.current.challengesY = e.nativeEvent.layout.y;
                      }}
                    >
                      <ChallengeTiles
                        tiles={challengeTiles}
                        statuses={challengeStatuses}
                        hoursUntilTomorrow={hoursUntilTomorrow}
                        onClaim={handleChallengeClaim}
                        claimRef={setClaimRef}
                      />
                    </View>
                  </>
                )}

                {/* Section Header */}
                <SetsSectionHeader
                  colors={colors}
                  activeCourseId={activeCourseId}
                  activeCourseTitle={activeCourseTitle}
                  openSetsMenu={openSetsMenu}
                  setSortSheetVisible={setSortSheetVisible}
                  setsSort={activeBookId ? DEFAULT_SETS_SORT : setsSort}
                  setsSortShortLabel={setsSortShortLabel}
                />

                {/* Поиск по наборам — у самих наборов (plan/done/home_redesign.md, 4.1) */}
                {searchVisible && (
                  <View style={styles.searchRow}>
                    <TextField
                      variant="search"
                      placeholder="Поиск по наборам"
                      value={searchQuery}
                      onChangeText={setSearchQuery}
                      // Поиск — исключение из правила «клавиатура не открывается сама»
                      autoFocus
                      style={styles.flex1}
                      inputStyle={
                        Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : undefined
                      }
                    />
                    <Button variant="quiet" size="s" title="Отмена" onPress={closeSearch} />
                  </View>
                )}

                <View
                  style={styles.setsList}
                  onLayout={(e) => {
                    scrollDepth.current.setsY = e.nativeEvent.layout.y;
                  }}
                >
                  {visibleSets.length === 0 && (
                    <Text
                      variant="bodySmall"
                      color="secondary"
                      align="center"
                      style={styles.noResults}
                    >
                      Ничего не нашлось по запросу «{searchQuery.trim()}»
                    </Text>
                  )}
                  {visibleSets.map((set, index) => (
                    <SetListItem
                      key={set.id}
                      set={set}
                      index={index}
                      colors={colors}
                      isTeacher={isTeacher}
                      lessonPlan={lessonPlan}
                      reviewStats={reviewStats}
                      setSetMenuTarget={setSetMenuTarget}
                      navigation={navigation}
                      homeworkDue={homeworkDueBySet[set.id] ?? null}
                      groupProgress={
                        teacherCourse.members?.length && teacherCourse.setProgress?.[set.id]
                          ? {
                              total: teacherCourse.members.length,
                              ...teacherCourse.setProgress[set.id],
                            }
                          : null
                      }
                    />
                  ))}
                  {/* Создание набора — в конце списка, у самих наборов (plan/done/home_redesign.md, 4.2) */}
                  <Pressable
                    onPress={() => {
                      triggerHaptic('selection');
                      Analytics.homeAction('create_set');
                      navigation?.navigate('SetEditor', {});
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Новый набор"
                    style={({ pressed }) => [
                      styles.newSetRow,
                      { borderColor: colors.border },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Plus size={iconSize.s} color={colors.primary} />
                    <Text variant="label" style={{ color: colors.primary }}>
                      Новый набор
                    </Text>
                  </Pressable>
                </View>
              </>
            )}
          </ScrollView>
        </View>

        <CoursesDrawer
          interactive={drawerCovering}
          translateX={drawerTranslateX}
          drawerWidth={drawerWidth}
          onGestureDecision={handleDrawerGestureDecision}
          onGestureSettled={handleDrawerSettled}
          colors={colors}
          insets={insets}
          courses={courses}
          activeCourseId={activeCourseId}
          isTeacher={isTeacher}
          getCourseStats={getCourseStats}
          courseMenuOpen={courseMenuOpen}
          onToggleCourseMenu={handleToggleCourseMenu}
          onDismissCourseMenu={handleDismissCourseMenu}
          editingCourseId={editingCourseId}
          editingTitle={editingTitle}
          onChangeEditingTitle={setEditingTitle}
          onSaveEditingTitle={saveCourseTitle}
          onCancelEditingTitle={cancelCourseEdit}
          editInputRef={editInputRef}
          isCreatingCourse={isCreatingCourse}
          showCourseHint={courseHint}
          newCourseTitle={newCourseTitle}
          onChangeNewCourseTitle={setNewCourseTitle}
          onStartCreatingCourse={handleStartCreatingCourse}
          onSubmitNewCourse={handleCreateCourse}
          newCourseInputRef={newCourseInputRef}
          onSelectCourse={handleSelectCourse}
          onJoinByCode={handleJoinByCodePress}
          onOpenInvite={openInviteModal}
          onOpenEditModal={openEditModal}
          onOpenDeleteModal={openDeleteModal}
          onOpenLeaveModal={openLeaveModal}
          onBackdropPress={handleDrawerBackdropPress}
          onRequestClose={handleDrawerRequestClose}
        />

        {/* Edit Course Modal */}
        <EditCourseDialog
          isEditModalVisible={isEditModalVisible}
          cancelCourseEdit={cancelCourseEdit}
          closeButton={closeButton}
          editModalInputRef={editModalInputRef}
          editingCourseId={editingCourseId}
          editingTitle={editingTitle}
          setEditingTitle={setEditingTitle}
          saveCourseTitle={saveCourseTitle}
        />

        {/* Delete Course Modal */}
        <DeleteCourseDialog
          deleteModalCourseId={deleteModalCourseId}
          closeDeleteModal={closeDeleteModal}
          closeButton={closeButton}
          colors={colors}
          confirmDeleteCourse={confirmDeleteCourse}
          deleteConfirmed={deleteConfirmed}
          setDeleteConfirmed={setDeleteConfirmed}
          deleteModalHasSets={deleteModalHasSets}
          deleteModalMessage={deleteModalMessage}
          deleteModalStudents={deleteModalStudents}
        />

        {/* Leave Course Modal */}
        <LeaveCourseDialog
          leaveModalCourseId={leaveModalCourseId}
          setLeaveModalCourseId={setLeaveModalCourseId}
          closeButton={closeButton}
          colors={colors}
          handleLeaveCourse={handleLeaveCourse}
          leaveLoading={leaveLoading}
          leaveModalCourseTitle={leaveModalCourseTitle}
        />

        {/* Invite Students Modal */}
        <NewCourseSheet
          visible={newCourseSheetVisible}
          onClose={() => setNewCourseSheetVisible(false)}
          onCreated={handleNewCourseCreated}
        />
        {joinCodeCourse && (
          <CourseJoinCodeDialog
            visible
            courseId={joinCodeCourse.id}
            courseTitle={joinCodeCourse.title}
            onClose={() => setJoinCodeCourse(null)}
          />
        )}

        <InviteStudentsDialog
          inviteModalCourseId={inviteModalCourseId}
          closeInviteModal={closeInviteModal}
          closeButton={closeButton}
          colors={colors}
          copyToClipboard={copyToClipboard}
          handleRegenerateInvite={handleRegenerateInvite}
          inviteBaseUrl={inviteBaseUrl}
          inviteCopied={inviteCopied}
          setInviteCopied={setInviteCopied}
          inviteJoinCode={inviteJoinCode}
          inviteLoading={inviteLoading}
          inviteRegenerating={inviteRegenerating}
          inviteToken={inviteToken}
        />

        {/* Sort Sheet */}
        <SetsSortSheet
          sortSheetVisible={sortSheetVisible}
          setSortSheetVisible={setSortSheetVisible}
          colors={colors}
          setsSort={setsSort}
          selectSetsSort={selectSetsSort}
        />

        <SetsSectionMenu
          visible={setsMenuVisible}
          onClose={() => setSetsMenuVisible(false)}
          sortLabel={setsSortShortLabel ?? ''}
          onSort={() =>
            afterSetsMenu(() => {
              Analytics.homeAction('sort');
              setSortSheetVisible(true);
            })
          }
          onSearch={() => {
            setSetsMenuVisible(false);
            Analytics.homeAction('search');
            setSearchVisible(true);
          }}
          onStudyAll={
            reviewStats.all.length > 0
              ? () =>
                  afterSetsMenu(() => {
                    Analytics.homeAction('study_all');
                    setShowStudyModeModal(true);
                  })
              : null
          }
          onCreateSet={() => {
            setSetsMenuVisible(false);
            Analytics.homeAction('create_set');
            navigation?.navigate('SetEditor', {});
          }}
          onCreateFromPhoto={() => {
            setSetsMenuVisible(false);
            openPhotoImport();
          }}
          onAddByLink={() =>
            afterSetsMenu(() => {
              Analytics.homeAction('add_by_link');
              setAddByLinkVisible(true);
            })
          }
          onJoinCourse={
            isTeacher === true
              ? null
              : () =>
                  afterSetsMenu(() => {
                    Analytics.homeAction('join_course');
                    setJoinByCodeVisible(true);
                  })
          }
        />

        <FocusSetSheet
          visible={focusSheetVisible}
          onClose={() => setFocusSheetVisible(false)}
          sets={lessonPlan.newSets}
          currentSetId={lessonPlan.focusSetId}
          manual={lessonPlan.focusManual}
          onSelect={selectFocusSet}
        />

        <AddByLinkSheet
          visible={addByLinkVisible}
          onClose={() => setAddByLinkVisible(false)}
          onCode={(code) => {
            // Окно превью — системный лист поверх приложения: открываем после того, как этот лист уедет
            setAddByLinkVisible(false);
            setTimeout(() => requestOpenShare(code), animation.sheet);
          }}
        />

        {/* Join by Code Modal */}
        <JoinByCodeModal
          visible={joinByCodeVisible}
          userId={currentUserId}
          onAccepted={(courseId, courseTitle) => {
            setJoinByCodeVisible(false);
            // Курс сразу в список, наборы курса — тихой синхронизацией (без мигания экрана)
            const { courses: storeCourses } = useCoursesStore.getState();
            if (!storeCourses.some((c) => c.id === courseId)) {
              useCoursesStore.setState({
                courses: [
                  ...storeCourses,
                  {
                    id: courseId,
                    title: courseTitle,
                    createdAt: Date.now(),
                    isStudentCourse: true,
                  },
                ],
              });
            }
            DatabaseService.syncStudentCourses();
            setActiveCourse(courseId);
            setDrawerOpen(false);
          }}
          onCenterCode={(code) => {
            // Окно центра — после того, как уедет окно ввода кода
            setJoinByCodeVisible(false);
            setTimeout(() => setCenterCode(code), animation.sheet);
          }}
          onDismiss={() => setJoinByCodeVisible(false)}
        />
        <CenterInviteModal
          code={centerCode}
          via="menu"
          onJoined={(info) => {
            setCenterCode(null);
            // Курс книги уже есть (продление) — главная сама переключилась на него; нет — выбор книги
            openCenterBooks((screen, params) => {
              if (screen === 'CenterBookPick') navigation.navigate('CenterBookPick', params);
            }, info.organization.id);
          }}
          onDismiss={() => setCenterCode(null)}
        />

        {/* Streak Modal */}
        <FreezeNoticeDialog {...freezeNotice} />
        <StreakDialog
          streakModalVisible={streakModalVisible}
          closeStreakModal={closeStreakModal}
          colors={colors}
          todayGoalReached={todayGoalReached}
          formatDays={formatDays}
          streakValue={streakValue}
          weekActivity={weekActivity}
          cardsLearned={cardsLearned}
          dailyGoal={dailyGoal}
          goalProgress={goalProgress}
          streakSupportText={streakSupportText}
          streakFreezes={streakFreezes}
          MAX_STREAK_FREEZES={MAX_STREAK_FREEZES}
          STREAK_FREEZE_PRICE={STREAK_FREEZE_PRICE}
          handleBuyStreakFreeze={handleBuyStreakFreeze}
          buyingFreeze={buyingFreeze}
        />

        <WhatsNewSheet {...whatsNew} />

        <StudyModeSheet
          visible={showStudyModeModal}
          onClose={() => setShowStudyModeModal(false)}
          subtitle={`${activeCourseTitle ? activeCourseTitle : 'Мои наборы'} • ${dueCards} ${pluralize(dueCards, 'карточка', 'карточки', 'карточек')}`}
          onSelectMode={handleSelectStudyMode}
          games={homeStudyModeGames}
          settings={{
            onlyHard,
            onToggleOnlyHard: () => setOnlyHard((v) => !v),
            wordLimit,
            onSelectWordLimit: setWordLimit,
          }}
        />
        {/* Set Action Sheet */}
        <SetActionSheet
          setMenuTarget={setMenuTarget}
          setSetMenuTarget={setSetMenuTarget}
          setMenuMoving={setMenuMoving}
          setSetMenuMoving={setSetMenuMoving}
          closeSetMenu={closeSetMenu}
          colors={colors}
          handleMoveSet={handleMoveSet}
          handleToggleSetHidden={handleToggleSetHidden}
          isTeacher={isTeacher}
          moveTargetCourses={moveTargetCourses}
          navigation={navigation}
        />
        <WidgetHowToSheet visible={startTasks.widgetSheet} onClose={startTasks.closeWidgetSheet} />
        <DiamondReward
          ref={diamondRewardRef}
          targetPosition={diamondTargetPos}
          onComplete={handleDiamondRewardComplete}
        />
        {streakCelebration.visible && (
          <Portal>
            <StreakCelebration {...streakCelebration} />
          </Portal>
        )}
      </View>
    </GestureDetector>
  );
}
