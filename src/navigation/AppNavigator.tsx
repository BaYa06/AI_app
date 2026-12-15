/**
 * App Navigator
 * @description Главный навигатор приложения
 */
import React, { useEffect } from 'react';
import { Linking, Platform } from 'react-native';
import { triggerHaptic } from '@/utils/haptic';
import { NavigationContainer, type LinkingOptions } from '@react-navigation/native';
import { navigationRef } from './navigationRef';
import { phScreen } from '@/services/posthog';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useThemeColors, useSettingsStore } from '@/store';
import type { RootStackParamList, MainTabParamList } from '@/types/navigation';
import { isNavigationUrl } from '@/services/widgetLinks';
import { getInitialPushData, onPushOpened } from '@/services/pushNotifications';
import { handlePushOpen } from '@/services/pushOpens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { typography, iconSize, spacing } from '@/constants';
import { GlassTabBar, isGlassTabBarSupported } from '@/components/ui';
// Панель вкладок — единственное место с Ionicons (брендбук, раздел 6)
import Ionicons from 'react-native-vector-icons/Ionicons';
import ReAnimated, {
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

function BounceIcon({ name, color, focused }: { name: string; color: string; focused: boolean }) {
  const scale = useSharedValue(1);
  const prevFocused = React.useRef(false);

  useEffect(() => {
    if (focused && !prevFocused.current) {
      scale.value = withSequence(
        withTiming(1.15, { duration: 130 }),
        withTiming(0.95, { duration: 100 }),
        withTiming(1.0, { duration: 100 })
      );
    }
    prevFocused.current = focused;
  }, [focused]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <ReAnimated.View style={animStyle}>
      <Ionicons name={name} size={iconSize.m} color={color} />
    </ReAnimated.View>
  );
}

// Экраны
import { HomeScreen } from '@/screens/HomeScreen';
import { LibraryScreen } from '@/screens/LibraryScreen';
import { LibraryCatalogScreen } from '@/screens/LibraryCatalogScreen';
import { LibrarySubjectScreen } from '@/screens/LibrarySubjectScreen';
import { LibraryCollectionScreen } from '@/screens/LibraryCollectionScreen';
import { LibraryBooksScreen } from '@/screens/LibraryBooksScreen';
import { StatisticsScreen } from '@/screens/StatisticsScreen';
import { ProfileScreen } from '@/screens/ProfileScreen';
import { SetDetailScreen } from '@/screens/SetDetailScreen';
import { StudyResultsScreen } from '@/screens/StudyResultsScreen';
import { CardEditorScreen } from '@/screens/CardEditorScreen';
import { SetEditorScreen } from '@/screens/SetEditorScreen';
import { MatchScreen } from '@/screens/MatchScreen';
import { MultipleChoiceScreen } from '@/screens/MultipleChoiceScreen';
import { WordBuilderScreen } from '@/screens/WordBuilderScreen';
import { StudyScreen } from '@/screens/StudyScreen';
import { StudyPlaceholderScreen } from '@/screens/StudyPlaceholderScreen';
import { AchievementsScreen } from '@/screens/AchievementsScreen';
import { NotificationSettingsScreen } from '@/screens/NotificationSettingsScreen';
import { LearningSettingsScreen } from '@/screens/LearningSettingsScreen';
import { MyDataScreen } from '@/screens/MyDataScreen';
import { BlockedAuthorsScreen } from '@/screens/BlockedAuthorsScreen';
import { WhatsNewScreen } from '@/screens/WhatsNewScreen';
import { SoundSettingsScreen } from '@/screens/SoundSettingsScreen';
import { FeedbackScreen } from '@/screens/FeedbackScreen';
import { SupportListScreen } from '@/screens/SupportListScreen';
import { SupportThreadScreen } from '@/screens/SupportThreadScreen';
import { LibrarySetDetailScreen } from '@/screens/LibrarySetDetailScreen';
import { BookDetailScreen } from '@/screens/BookDetailScreen';
import { CenterBookPickScreen } from '@/screens/center/CenterBookPickScreen';
import { CourseBooksScreen } from '@/screens/CourseBooksScreen';
import { MyPublicationsScreen } from '@/screens/MyPublicationsScreen';
import {
  COMMUNITY_LIBRARY_ENABLED,
  LIBRARY_CATALOG_ENABLED,
  TEACHER_INSIGHTS_ENABLED,
  TEACHER_LESSON_PREP_ENABLED,
} from '@/config/features';
import { rewriteTeacherLink } from '@/services/teacherNotifications';
import { PersonalInfoScreen } from '@/screens/PersonalInfoScreen';
import { SecurityScreen } from '@/screens/SecurityScreen';
import { TeacherCourseStatsScreen } from '@/screens/TeacherCourseStatsScreen';
import { TeacherStudentsScreen } from '@/screens/TeacherStudentsScreen';
import { TeacherHomeworkScreen } from '@/screens/TeacherHomeworkScreen';
import { TeacherHomeworkHistoryScreen } from '@/screens/TeacherHomeworkHistoryScreen';
import { TeacherLessonPrepScreen } from '@/screens/TeacherLessonPrepScreen';
import { TeacherNotificationsScreen } from '@/screens/TeacherNotificationsScreen';
import { StudentInsightScreen } from '@/screens/StudentInsightScreen';
import { TeacherReportScreen } from '@/screens/TeacherReportScreen';
import { StudentHomeworkScreen } from '@/screens/StudentHomeworkScreen';
import { HomeworkDoneScreen } from '@/screens/HomeworkDoneScreen';
import { StudentDetailScreen } from '@/screens/StudentDetailScreen';
import { ExamLobbyScreen } from '@/screens/ExamLobbyScreen';
import { ExamSetupScreen } from '@/screens/ExamSetupScreen';
import { ExamBuildScreen } from '@/screens/ExamBuildScreen';
import { ExamPreviewScreen } from '@/screens/ExamPreviewScreen';
import { ExamResultsScreen } from '@/screens/ExamResultsScreen';
import { ExamQuestionScreen } from '@/screens/ExamQuestionScreen';
import { ExamStudentScreen } from '@/screens/ExamStudentScreen';
import { TestHistoryScreen } from '@/screens/TestHistoryScreen';
import { CourseLeaderboardScreen } from '@/screens/CourseLeaderboardScreen';
import { TestLobbyScreen } from '@/screens/TestLobbyScreen';
import { LiveTestScreen } from '@/screens/LiveTestScreen';
import { TeacherDemoTestScreen } from '@/screens/TeacherDemoTestScreen';
import { TestResultsTeacherScreen } from '@/screens/TestResultsTeacherScreen';
import { WarmupResultsScreen } from '@/screens/WarmupResultsScreen';
import { TestJoinScreen } from '@/screens/TestJoinScreen';
import { TestWaitingScreen } from '@/screens/TestWaitingScreen';
import { ExamTakeScreen } from '@/screens/ExamTakeScreen';
import { WorksheetScreen } from '@/screens/WorksheetScreen';
import { WorksheetResultScreen } from '@/screens/WorksheetResultScreen';
import { ExamResultScreen } from '@/screens/ExamResultScreen';
import { MyExamsScreen } from '@/screens/MyExamsScreen';
import { TestExamScreen } from '@/screens/TestExamScreen';
import { TestDoneScreen } from '@/screens/TestDoneScreen';
import { ContextFillScreen } from '@/screens/ContextFillScreen';
import { AudioLearningScreen } from '@/screens/AudioLearningScreen';
import { ImportFilesScreen } from '@/screens/ImportFilesScreen';
import { PreviewImportScreen } from '@/screens/PreviewImportScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

// ==================== TAB NAVIGATOR ====================

function MainTabs() {
  const colors = useThemeColors();
  const isTeacher = useSettingsStore((s) => s.isTeacher);
  const insets = useSafeAreaInsets();
  // Иконка 24 + подпись 16 + зазор 4; снизу — полный safe area (или 8 без «полоски Home»)
  const tabBarPaddingTop = spacing.xs;
  const tabBarPaddingBottom = insets.bottom > 0 ? insets.bottom : spacing.xs;
  const tabBarHeight =
    tabBarPaddingTop +
    iconSize.m +
    spacing.xxs +
    typography.caption.lineHeight! +
    tabBarPaddingBottom;

  // Синхронизируем CSS-переменную --app-bg с текущей темой (для ios-pwa-fix.css)
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--app-bg', colors.background);
      document.body.style.backgroundColor = colors.background;
    }
  }, [colors.background]);

  return (
    <Tab.Navigator
      // Без этого фона экран-вкладка сидит на нативном (белом по умолчанию) фоне окна.
      sceneContainerStyle={{ backgroundColor: colors.background }}
      // iOS: плавающая стеклянная капсула на Swift (plan/done/liquid_glass.md, Glass 4.1) —
      // контент вкладок уходит под неё (отступ — useTabBarOverlayInset). Android и веб — обычная панель.
      tabBar={isGlassTabBarSupported ? (props) => <GlassTabBar {...props} /> : undefined}
      screenOptions={{
        headerShown: false,
        lazy: true,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textTertiary,
        tabBarShowLabel: true,
        tabBarLabelPosition: 'below-icon',
        tabBarStyle: {
          backgroundColor: colors.background,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          elevation: 0,
          shadowOpacity: 0,
          paddingTop: tabBarPaddingTop,
          paddingBottom: tabBarPaddingBottom,
          height: tabBarHeight,
        },
        tabBarLabelStyle: {
          ...typography.caption,
          fontWeight: '600',
          marginTop: spacing.xxs,
        },
        tabBarItemStyle: {
          paddingVertical: 0,
        },
      }}
    >
      <Tab.Screen
        name="Home"
        options={{
          tabBarLabel: 'Главная',
          tabBarIcon: ({ color, focused }) => (
            <BounceIcon name="home" color={color} focused={focused} />
          ),
        }}
        listeners={{ tabPress: () => triggerHaptic('selection') }}
      >
        {(props) => <HomeScreen {...props} />}
      </Tab.Screen>
      <Tab.Screen
        name="Library"
        options={{
          tabBarLabel: 'Библиотека',
          tabBarIcon: ({ color, focused }) => (
            <BounceIcon name="albums" color={color} focused={focused} />
          ),
        }}
        listeners={{ tabPress: () => triggerHaptic('selection') }}
      >
        {() => (LIBRARY_CATALOG_ENABLED ? <LibraryCatalogScreen /> : <LibraryScreen />)}
      </Tab.Screen>
      <Tab.Screen
        name="TestTab"
        options={{
          tabBarLabel: 'Тест',
          tabBarIcon: ({ color, focused }) => (
            <BounceIcon name="qr-code" color={color} focused={focused} />
          ),
          // Подключение к тесту по коду — только для учеников
          ...(isTeacher
            ? { tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }
            : null),
        }}
        listeners={{ tabPress: () => triggerHaptic('selection') }}
      >
        {(props) => <TestJoinScreen {...(props as any)} />}
      </Tab.Screen>
      <Tab.Screen
        name="Study"
        options={{
          tabBarIcon: ({ color, focused }) => (
            <BounceIcon name="school" color={color} focused={focused} />
          ),
          tabBarButton: () => null,
          tabBarItemStyle: { display: 'none' },
        }}
        listeners={{ tabPress: () => triggerHaptic('selection') }}
      >
        {() => <StudyPlaceholderScreen />}
      </Tab.Screen>
      <Tab.Screen
        name="Statistics"
        options={{
          tabBarIcon: ({ color, focused }) => (
            <BounceIcon name="stats-chart" color={color} focused={focused} />
          ),
          tabBarButton: () => null,
          tabBarItemStyle: { display: 'none' },
        }}
        listeners={{ tabPress: () => triggerHaptic('selection') }}
      >
        {(props) => <StatisticsScreen {...props} />}
      </Tab.Screen>
      <Tab.Screen
        name="Profile"
        options={{
          tabBarLabel: 'Профиль',
          tabBarIcon: ({ color, focused }) => (
            <BounceIcon name="person" color={color} focused={focused} />
          ),
        }}
        listeners={{ tabPress: () => triggerHaptic('selection') }}
      >
        {(props) => <ProfileScreen {...props} />}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

// ==================== ROOT STACK ====================

// Native-only linking: deep links для iOS/Android.
// На вебе НЕ используется — React Navigation работает как memory router
// (не пишет в window.history, не привязывается к URL).
// Это ключевое решение проблемы с кнопкой "назад": без linking нет URL-based
// сброса стека. Приглашения (/join/TOKEN) обрабатываются отдельно в App.tsx.
// Из flashly:// пропускаем только ссылки виджета (plan/new/widgets.md, 0.3): lesson и set/<setId>.
// Вход (flashly://auth-callback) и приглашения по-прежнему разбирает App.tsx.
// Тап по пушу (plan/new/push_notifications.md, 0.5) идёт сюда же: data.link пуша — та же flashly:// ссылка.
/** Ссылка пуша учителя на экран этапа, выключенного флагом, — на ближайший работающий экран */
function teacherPushLink(link: string | null): string | null {
  return link
    ? rewriteTeacherLink(link, {
        lessonPrep: TEACHER_LESSON_PREP_ENABLED,
        insights: TEACHER_INSIGHTS_ENABLED,
      })
    : null;
}

const NATIVE_LINKING: LinkingOptions<RootStackParamList> = {
  prefixes: ['flashly://'],
  filter: isNavigationUrl,
  // Холодный старт: сначала обычная ссылка (виджет), иначе — пуш, которым открыли приложение
  async getInitialURL() {
    const url = await Linking.getInitialURL();
    if (url) return url;
    return teacherPushLink(handlePushOpen(await getInitialPushData()));
  },
  subscribe(listener) {
    const linkSubscription = Linking.addEventListener('url', ({ url }) => listener(url));
    const unsubscribePush = onPushOpened((data) => {
      const link = teacherPushLink(handlePushOpen(data));
      if (link) listener(link);
    });
    return () => {
      linkSubscription.remove();
      unsubscribePush();
    };
  },
  config: {
    screens: {
      Main: {
        path: '',
        screens: {
          // flashly://lesson?from=widget — главная сама запускает урок дня (экрана урока нет, его собирает главная)
          Home: 'lesson',
          Library: 'library',
          TestTab: 'test',
          Study: 'study-tab',
          Statistics: 'statistics',
          Profile: 'profile',
        },
      },
      SetDetail: 'set/:setId',
      Match: 'match',
      MultipleChoice: 'multiple-choice',
      WordBuilder: 'word-builder',
      AudioLearning: 'audio-learning',
      Study: 'study',
      StudyResults: 'study-results',
      CardEditor: 'card-editor',
      Achievements: 'achievements',
      NotificationSettings: 'notification-settings',
      LearningSettings: 'learning-settings',
      SoundSettings: 'sound-settings',
      Feedback: 'feedback',
      // Push «Команда Flashly ответила» (plan/new/support_threads.md): flashly://support/<id>?from=push
      SupportThread: 'support/:id',
      // Push «Результат экзамена» (plan/new/live_exam.md): flashly://exam-result/<sessionId>?from=push
      ExamResult: 'exam-result/:sessionId',
      ...(COMMUNITY_LIBRARY_ENABLED ? { LibrarySetDetail: 'library-set/:setId' } : null),
      BookDetail: 'book/:bookId',
      CourseBooks: 'course-books/:courseId',
      ...(COMMUNITY_LIBRARY_ENABLED ? { MyPublications: 'my-publications' } : null),
      PersonalInfo: 'personal-info',
      Security: 'security',
      SetEditor: 'set-editor',
      CourseLeaderboard: 'rating/:courseId',
      TeacherCourseStats: 'teacher/:courseId',
      TeacherStudents: 'teacher/:courseId/students',
      StudentHomework: 'homework/:homeworkId',
      // Пуши и колокольчик учителя (plan/done/teacher_cabinet.md, этап 4). Экран выключенного этапа
      // в ссылке заменяет teacherPushLink.
      ...(TEACHER_LESSON_PREP_ENABLED ? { TeacherLessonPrep: 'lesson-prep/:courseId' } : null),
      TeacherHomework: 'teacher-homework/:courseId/:homeworkId',
      ...(TEACHER_INSIGHTS_ENABLED
        ? {
            StudentDetail: 'teacher-student/:courseId/:studentId',
            TeacherNotifications: 'teacher-notifications',
          }
        : null),
    },
  },
};

/** Экран для PostHog ($screen): шлём только при смене экрана, не на каждое изменение параметров */
let lastScreen: string | undefined;
function trackScreen() {
  const name = navigationRef.getCurrentRoute()?.name;
  if (name && name !== lastScreen) {
    lastScreen = name;
    phScreen(name);
  }
}

export function AppNavigator() {
  const colors = useThemeColors();

  // Веб: тап по пушу открывает страницу с ?push_id= — отмечаем открытие (переход не нужен, это главная)
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    getInitialPushData()
      .then(handlePushOpen)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web') return;

    // Sentinel: добавляем запись поверх текущей позиции в history.
    // Это нужно чтобы кнопка "назад" вызывала popstate (мы перехватываем),
    // а не уводила пользователя с приложения сразу.
    // URL не меняется — мы явно передаём window.location.href.
    window.history.pushState({ __sentinel: true }, '', window.location.href);

    const handlePopState = () => {
      const nav = navigationRef.current;
      if (nav?.canGoBack()) {
        // Восстанавливаем sentinel для следующего нажатия назад
        window.history.pushState({ __sentinel: true }, '', window.location.href);
        nav.goBack();
      }
      // canGoBack() === false: sentinel не восстанавливаем.
      // Следующий back button выйдет из PWA или уйдёт на предыдущий сайт — это правильно.
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  return (
    <NavigationContainer
      ref={navigationRef}
      linking={Platform.OS !== 'web' ? NATIVE_LINKING : undefined}
      onReady={trackScreen}
      onStateChange={trackScreen}
    >
      <Stack.Navigator
        screenOptions={{
          headerStyle: {
            backgroundColor: colors.surface,
          },
          headerTintColor: colors.textPrimary,
          headerTitleStyle: {
            fontWeight: '600',
          },
          headerShadowVisible: false,
          contentStyle: {
            backgroundColor: colors.background,
          },
          animation: Platform.OS === 'android' ? 'fade' : 'slide_from_right',
          animationDuration: 280,
          gestureEnabled: Platform.OS === 'ios',
        }}
      >
        <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
        <Stack.Screen
          name="SetDetail"
          component={SetDetailScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen name="Match" component={MatchScreen} options={{ headerShown: false }} />
        <Stack.Screen
          name="MultipleChoice"
          component={MultipleChoiceScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="WordBuilder"
          component={WordBuilderScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="AudioLearning"
          component={AudioLearningScreen}
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <Stack.Screen
          name="Study"
          component={StudyScreen}
          options={{
            title: 'Изучение',
            headerShown: false,
            gestureEnabled: false, // Нельзя свайпнуть назад во время изучения
          }}
        />
        <Stack.Screen
          name="StudyResults"
          component={StudyResultsScreen}
          options={{
            title: 'Результаты',
            headerShown: false,
            gestureEnabled: false,
          }}
        />
        <Stack.Screen
          name="CardEditor"
          component={CardEditorScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="Achievements"
          component={AchievementsScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="NotificationSettings"
          component={NotificationSettingsScreen}
          options={{
            headerShown: false,
            animation: 'slide_from_right',
            animationDuration: 300,
          }}
        />
        <Stack.Screen
          name="MyData"
          component={MyDataScreen}
          options={{
            headerShown: false,
            animation: 'slide_from_right',
            animationDuration: 300,
          }}
        />
        <Stack.Screen
          name="BlockedAuthors"
          component={BlockedAuthorsScreen}
          options={{
            headerShown: false,
            animation: 'slide_from_right',
            animationDuration: 300,
          }}
        />
        <Stack.Screen
          name="WhatsNew"
          component={WhatsNewScreen}
          options={{
            headerShown: false,
            animation: 'slide_from_right',
            animationDuration: 300,
          }}
        />
        <Stack.Screen
          name="LearningSettings"
          component={LearningSettingsScreen}
          options={{
            headerShown: false,
            animation: 'slide_from_right',
            animationDuration: 300,
          }}
        />
        <Stack.Screen
          name="SoundSettings"
          component={SoundSettingsScreen}
          options={{
            headerShown: false,
            animation: 'slide_from_right',
            animationDuration: 300,
          }}
        />
        <Stack.Screen
          name="Feedback"
          component={FeedbackScreen}
          options={{
            headerShown: false,
            animation: 'slide_from_right',
            animationDuration: 300,
          }}
        />
        <Stack.Screen
          name="Support"
          component={SupportListScreen}
          options={{
            headerShown: false,
            animation: 'slide_from_right',
            animationDuration: 300,
          }}
        />
        <Stack.Screen
          name="SupportThread"
          component={SupportThreadScreen}
          options={{
            headerShown: false,
            animation: 'slide_from_right',
            animationDuration: 300,
          }}
        />
        {COMMUNITY_LIBRARY_ENABLED && (
          <Stack.Screen
            name="LibrarySetDetail"
            component={LibrarySetDetailScreen}
            options={{ headerShown: false }}
          />
        )}
        <Stack.Screen
          name="BookDetail"
          component={BookDetailScreen}
          options={{ headerShown: false }}
        />
        {/* Выбор книги учебного центра после кода (plan/new/center_books.md, этап 7) */}
        <Stack.Screen
          name="CenterBookPick"
          component={CenterBookPickScreen}
          options={{ headerShown: false }}
        />
        {LIBRARY_CATALOG_ENABLED && (
          <Stack.Screen
            name="LibrarySubject"
            component={LibrarySubjectScreen}
            options={{ headerShown: false }}
          />
        )}
        {LIBRARY_CATALOG_ENABLED && (
          <Stack.Screen
            name="LibraryCollection"
            component={LibraryCollectionScreen}
            options={{ headerShown: false }}
          />
        )}
        {LIBRARY_CATALOG_ENABLED && (
          <Stack.Screen
            name="LibraryBooks"
            component={LibraryBooksScreen}
            options={{ headerShown: false }}
          />
        )}
        <Stack.Screen
          name="CourseBooks"
          component={CourseBooksScreen}
          options={{ headerShown: false }}
        />
        {COMMUNITY_LIBRARY_ENABLED && (
          <Stack.Screen
            name="MyPublications"
            component={MyPublicationsScreen}
            options={{ headerShown: false }}
          />
        )}
        <Stack.Screen
          name="PersonalInfo"
          component={PersonalInfoScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen name="Security" component={SecurityScreen} options={{ headerShown: false }} />
        <Stack.Screen
          name="TeacherCourseStats"
          component={TeacherCourseStatsScreen}
          options={{ headerShown: false, animation: 'slide_from_left', animationDuration: 280 }}
        />
        <Stack.Screen
          name="TeacherStudents"
          component={TeacherStudentsScreen}
          options={{ headerShown: false, gestureEnabled: true }}
        />
        <Stack.Screen
          name="HomeworkDone"
          component={HomeworkDoneScreen}
          options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }}
        />
        <Stack.Screen
          name="StudentHomework"
          component={StudentHomeworkScreen}
          options={{ headerShown: false, gestureEnabled: true }}
        />
        {/* Тест с пропусками (plan/new/test_builder.md, Tests 17): уход — через «Выйти?» */}
        <Stack.Screen
          name="Worksheet"
          component={WorksheetScreen}
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <Stack.Screen
          name="WorksheetResult"
          component={WorksheetResultScreen}
          options={{ headerShown: false, gestureEnabled: true }}
        />
        <Stack.Screen
          name="TeacherHomework"
          component={TeacherHomeworkScreen}
          options={{ headerShown: false, gestureEnabled: true }}
        />
        <Stack.Screen
          name="TeacherHomeworkHistory"
          component={TeacherHomeworkHistoryScreen}
          options={{ headerShown: false, gestureEnabled: true }}
        />
        <Stack.Screen
          name="TeacherReport"
          component={TeacherReportScreen}
          options={{ headerShown: false, gestureEnabled: true }}
        />
        <Stack.Screen
          name="TeacherNotifications"
          component={TeacherNotificationsScreen}
          options={{ headerShown: false, gestureEnabled: true }}
        />
        <Stack.Screen
          name="TeacherLessonPrep"
          component={TeacherLessonPrepScreen}
          options={{ headerShown: false, gestureEnabled: true }}
        />
        <Stack.Screen
          name="StudentDetail"
          // Этап 4: новый экран ученика за флагом, прежний остаётся для отката
          component={TEACHER_INSIGHTS_ENABLED ? StudentInsightScreen : StudentDetailScreen}
          options={{ headerShown: false, gestureEnabled: true }}
        />
        <Stack.Screen
          name="ExamLobby"
          component={ExamLobbyScreen}
          options={{ headerShown: false, gestureEnabled: true }}
        />
        {/* Экзамен с оценкой — учитель (plan/new/live_exam.md) */}
        <Stack.Screen
          name="ExamSetup"
          component={ExamSetupScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="ExamBuild"
          component={ExamBuildScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="ExamPreview"
          component={ExamPreviewScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="ExamResults"
          component={ExamResultsScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="ExamQuestion"
          component={ExamQuestionScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="ExamStudent"
          component={ExamStudentScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="TestHistory"
          component={TestHistoryScreen}
          options={{ headerShown: false, gestureEnabled: true }}
        />
        <Stack.Screen
          name="CourseLeaderboard"
          component={CourseLeaderboardScreen}
          options={{ headerShown: false, gestureEnabled: true }}
        />
        <Stack.Screen
          name="TestLobby"
          component={TestLobbyScreen}
          options={{ headerShown: false, gestureEnabled: true }}
        />
        <Stack.Screen
          name="TeacherDemoTest"
          component={TeacherDemoTestScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="LiveTest"
          component={LiveTestScreen}
          options={{ headerShown: false, gestureEnabled: true }}
        />
        <Stack.Screen
          name="TestResultsTeacher"
          component={TestResultsTeacherScreen}
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <Stack.Screen
          name="WarmupResults"
          component={WarmupResultsScreen}
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <Stack.Screen
          name="TestJoin"
          component={TestJoinScreen}
          options={{ headerShown: false, gestureEnabled: true }}
        />
        <Stack.Screen
          name="TestWaiting"
          component={TestWaitingScreen}
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <Stack.Screen
          name="TestExam"
          component={TestExamScreen}
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <Stack.Screen
          name="TestDone"
          component={TestDoneScreen}
          options={{ headerShown: false, gestureEnabled: false }}
        />
        {/* Живой экзамен, движок 2 (plan/new/live_exam.md) */}
        <Stack.Screen
          name="ExamTake"
          component={ExamTakeScreen}
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <Stack.Screen
          name="ExamResult"
          component={ExamResultScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen name="MyExams" component={MyExamsScreen} options={{ headerShown: false }} />
        <Stack.Screen
          name="ContextFill"
          component={ContextFillScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="SetEditor"
          component={SetEditorScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="ImportFiles"
          component={ImportFilesScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="PreviewImport"
          component={PreviewImportScreen}
          options={{ headerShown: false }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
