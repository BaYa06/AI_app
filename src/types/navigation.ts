/**
 * Типы для навигации
 */
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';
import type { StudyMode } from './index';

// ==================== УРОК ДНЯ ====================

/** Часть урока дня: повторение (тест) → новые слова (карточки) → проверка новых (тест); ошибки — отдельно */
export type LessonPart = 'review' | 'new' | 'check' | 'mistakes';

/** Экран тренировки открыт из урока дня (plan/done/home_redesign.md, шаг 1.3) */
export interface LessonRouteParams {
  part: LessonPart;
  /** Новые слова урока — для следующих частей */
  newIds: string[];
  /** Когда урок начат (мс) и сколько в нём слов на повторение — для аналитики lesson_completed (6.1) */
  startedAt?: number;
  reviewCount?: number;
}

// ==================== СЕССИЯ НАБОРА ====================

/** Этап сессии «Изучить» (plan/new/study_session.md). «На слух» — вариант Теста: звучит слово, ответ из 4 */
export type SessionStage = 'cards' | 'pairs' | 'test' | 'listen' | 'context' | 'build';

/** Этап и его слова — уже отобранные под этап (слово без примера в «Слово в контексте» не попадает) */
export interface SessionStageRoute {
  stage: SessionStage;
  cardIds: string[];
}

/** Экран тренировки открыт из сессии набора: этапы идут подряд, без итогов между ними */
export interface SessionRouteParams {
  setId: string;
  stages: SessionStageRoute[];
  /** Текущий этап */
  index: number;
  startedAt: number;
  /** Счётчик ответов дня на старте сессии: «+N опыта» = счётчик сейчас − xpBase (1 ответ = 1 очко) */
  xpBase?: number;
  /** Серия выросла на одном из этапов — празднуем на итогах сессии, а не посреди неё */
  streakCount?: number;
}

// ==================== ROOT STACK ====================

export type RootStackParamList = {
  Main: NavigatorScreenParams<MainTabParamList>;
  SetDetail: { setId: string };
  Study: {
    setId: string;
    mode: StudyMode;
    errorCardsFronts?: string[];
    studyAll?: boolean;
    cardLimit?: number;
    onlyHard?: boolean;
    dueCardIds?: string[];
    // Параметры фазы
    phaseId?: string;
    totalPhaseCards?: number;
    studiedInPhase?: number;
    phaseOffset?: number;
    phaseFailedIds?: string[];
    lesson?: LessonRouteParams;
    session?: SessionRouteParams;
  };
  StudyResults: {
    setId: string;
    totalCards: number;
    learnedCards: number;
    timeSpent: number;
    errors: number;
    errorCards: Array<{ id?: string; front: string; back: string; rating: number }>;
    modeTitle?: string;
    cardLimit?: number;
    dueCardIds?: string[];
    nextMode?: 'study' | 'match' | 'multipleChoice' | 'audio' | 'wordBuilder';
    // Параметры фазы
    phaseId?: string;
    totalPhaseCards?: number;
    studiedInPhase?: number;
    phaseOffset?: number;
    phaseFailedIds?: string[];
    onlyHard?: boolean;
    // Streak celebration
    streakIncreased?: boolean;
    newStreakCount?: number;
    lesson?: LessonRouteParams;
    session?: SessionRouteParams;
    /** Этап сессии пропущен («Не могу слушать») — для аналитики */
    sessionStageSkipped?: boolean;
  };
  CardEditor: { setId: string; cardId?: string };
  SetEditor: { setId?: string; autoFocusTitle?: boolean };
  Match: {
    setId: string;
    cardLimit?: number;
    dueCardIds?: string[];
    // Параметры фазы
    phaseId?: string;
    totalPhaseCards?: number;
    studiedInPhase?: number;
    phaseOffset?: number;
    phaseFailedIds?: string[];
    session?: SessionRouteParams;
  };
  MultipleChoice: {
    setId: string;
    cardLimit?: number;
    questionIndex?: number;
    totalQuestions?: number;
    dueCardIds?: string[];
    // Параметры фазы
    phaseId?: string;
    totalPhaseCards?: number;
    studiedInPhase?: number;
    phaseOffset?: number;
    phaseFailedIds?: string[];
    // Challenge mode
    challengeMode?: boolean;
    timeLimit?: number;
    sniperMode?: boolean;
    forgottenMode?: boolean;
    lesson?: LessonRouteParams;
    session?: SessionRouteParams;
    /** «На слух»: вместо слова звучит озвучка (Session 4) */
    listen?: boolean;
  };
  WordBuilder: {
    setId: string;
    cardLimit?: number;
    dueCardIds?: string[];
    // Параметры фазы
    phaseId?: string;
    totalPhaseCards?: number;
    studiedInPhase?: number;
    phaseOffset?: number;
    phaseFailedIds?: string[];
    session?: SessionRouteParams;
  };
  AudioLearning: {
    setId: string;
    cardLimit?: number;
    dueCardIds?: string[];
    // Параметры фазы
    phaseId?: string;
    totalPhaseCards?: number;
    studiedInPhase?: number;
    phaseOffset?: number;
    phaseFailedIds?: string[];
  };
  LibrarySetDetail: { setId: string };
  /** Каталог библиотеки (plan/done/library_catalog.md): экран предмета и экран подборки */
  LibrarySubject: { slug: string; title?: string };
  LibraryCollection: { collectionId: string; title?: string };
  LibraryBooks: undefined;
  BookDetail: { bookId: string };
  /** Выбор книги сразу после кода учебного центра (plan/new/center_books.md, этап 7) */
  CenterBookPick: { orgId?: string } | undefined;
  CourseBooks: { courseId: string; courseTitle: string };
  MyPublications: undefined;
  PersonalInfo: undefined;
  Security: undefined;
  Achievements: undefined;
  NotificationSettings: undefined;
  LearningSettings: undefined;
  /** «Мои данные» для напоминаний (plan/new/push_notifications.md, 2.7) */
  MyData: undefined;
  /** «Заблокированные авторы» — наборы по ссылке (plan/new/share_set.md, Share 6) */
  BlockedAuthors: undefined;
  /** История новостей «Что нового» (plan/new/whats_new.md, News 4) */
  WhatsNew: undefined;
  SoundSettings: undefined;
  Feedback: undefined;
  /** «Мои обращения» и переписка (plan/new/support_threads.md, Support 4) */
  Support: undefined;
  SupportThread: { id: string; from?: string };
  Settings: undefined;
  Search: undefined;
  TeacherCourseStats: { courseId: string; courseTitle: string };
  TeacherStudents: {
    courseId: string;
    courseTitle: string;
    /** С какого фильтра открыть список (главная учителя → «Не заходят 7+ дней») */
    filter?: 'all' | 'active' | 'away3d' | 'away7d';
  };
  /** «Задание сдано!» (plan/done/teacher_cabinet.md, Teacher 28) */
  HomeworkDone: { homeworkId: string; late: boolean; score: number; diamonds: number };
  /** Экран задания ученика (plan/done/teacher_cabinet.md, Teacher 27) */
  StudentHomework: { homeworkId: string; from?: string };
  /** Тест с пропусками — прохождение (plan/new/test_builder.md, Tests 17) */
  Worksheet: { homeworkId: string };
  /** Результат и разбор теста (Tests 19); justSubmitted — только что сдал: «+алмазы» */
  /** afterTest — открыт сразу после сдачи: «Готово» ведёт на главную, а не к карточке задания */
  WorksheetResult: { homeworkId: string; justSubmitted?: boolean; afterTest?: boolean };
  /** Сдача задания учителем (plan/done/teacher_cabinet.md, Teacher 21) */
  /** courseTitle нет, когда экран открыт ссылкой из пуша учителю */
  TeacherHomework: { homeworkId: string; courseId: string; courseTitle?: string };
  /** История заданий курса: идут сейчас, прошедшие, отменённые (Teacher 57) */
  TeacherHomeworkHistory: { courseId: string; courseTitle?: string };
  /**
   * Ученик глазами учителя. По ссылке из пуша (этап 4) приходят только courseId и studentId —
   * новый экран (StudentInsightScreen) остальное загружает сам.
   */
  StudentDetail: {
    courseId: string;
    courseTitle: string;
    studentId: string;
    studentName: string;
    studentInitials: string;
    streak: number;
    todayCards: number;
    lastActivity: string;
  };
  /**
   * Отчёт (экран 14, Teacher 55): вкладка «Родителям» — по ученику, «Группе» — по курсу.
   * studentId нет — открывается вкладка «Группе».
   */
  TeacherReport: {
    courseId: string;
    courseTitle?: string;
    studentId?: string;
    studentName?: string;
  };
  /**
   * Настройка живого теста. cardIds — тест по списку слов вместо набора, purpose = 'warmup' —
   * разминка перед уроком, title — заголовок («Ünite 4 · проверка задания») (Teacher 39).
   */
  ExamLobby: {
    courseId: string;
    courseTitle: string;
    cardIds?: string[];
    purpose?: 'warmup';
    title?: string;
  };
  /** Колокольчик учителя — список уведомлений (Teacher 49) */
  TeacherNotifications: undefined;
  /** Экран 10 «Перед уроком» (Teacher 38) */
  TeacherLessonPrep: { courseId: string; courseTitle?: string };
  TestHistory: { courseId: string; courseTitle: string };
  /** Рейтинг курса за неделю (week: 'previous' — сразу итоги прошлой недели) */
  CourseLeaderboard: { courseId: string; courseTitle?: string; week?: 'current' | 'previous' };
  TestLobby: {
    courseId: string;
    courseTitle: string;
    sessionId: string;
    code: string;
    testMode: string;
    questionCount: number;
    timePerQuestion: number;
  };
  /** Демо живого теста с ботами — только на устройстве (Start 6.2) */
  TeacherDemoTest: undefined;
  LiveTest: {
    courseId: string;
    courseTitle: string;
    sessionId: string;
  };
  /** Итоги разминки (П4, Teacher 41) */
  WarmupResults: {
    courseId: string;
    courseTitle: string;
    sessionId: string;
  };
  TestResultsTeacher: {
    courseId: string;
    courseTitle: string;
    sessionId: string;
  };
  TestJoin: undefined;
  /** Живой экзамен, движок 2 (plan/new/live_exam.md): экран ученика */
  ExamTake: { sessionId: string; participantId: string; exitControl?: boolean; setTitle?: string };
  /** «Мой результат» — разбор экзамена у ученика */
  ExamResult: { sessionId: string; setTitle?: string };
  /** «Мои экзамены» ученика */
  MyExams: undefined;
  /** Учитель: настройка экзамена с оценкой */
  ExamSetup: { courseId: string; courseTitle: string };
  /** Учитель: «Собираем экзамен» — шаги сборки с настоящими цифрами */
  ExamBuild: {
    courseId: string;
    courseTitle: string;
    sessionId: string;
    steps: { key: string; title: string; detail: string }[];
    warnings: { code: string; text: string }[];
  };
  /** Учитель: превью «что увидят ученики» */
  ExamPreview: { courseId: string; courseTitle: string; sessionId: string };
  /** Учитель: итоги экзамена движка 2 */
  ExamResults: { courseId: string; courseTitle: string; sessionId: string };
  /** Учитель: разбор одного вопроса */
  ExamQuestion: { sessionId: string; itemId: string };
  /** Учитель: карточка ученика в итогах экзамена */
  ExamStudent: { sessionId: string; participantId: string; courseId: string };
  TestWaiting: {
    sessionId: string;
    participantId: string;
    setTitle: string;
    teacherName: string;
    testMode: string;
    questionCount: number;
    timePerQuestion: number;
    // Учитель включил контроль выхода из приложения (plan/done/exam_lockdown.md)
    exitControl?: boolean;
    /** 2 — экзамен (plan/new/live_exam.md): после старта открыть ExamTake */
    engine?: number;
  };
  TestExam: {
    sessionId: string;
    participantId: string;
    testMode: string;
    questionCount: number;
    timePerQuestion: number;
    // С какого вопроса начинать — используется при переподключении к уже идущему тесту
    // (см. TestJoinScreen.tsx, alreadyJoined). По умолчанию 0.
    initialQuestionIndex?: number;
    // Учитель включил контроль выхода из приложения (plan/done/exam_lockdown.md)
    exitControl?: boolean;
  };
  TestDone: {
    correct: number;
    total: number;
    // Попытка завершена досрочно: вышел из приложения, перезапустил его или нажал «Завершить»
    leftReason?: 'manual' | 'background' | 'relaunch';
    answered?: number;
    // Куда вернуться, если учитель разрешит продолжить (только при leftReason)
    resume?: {
      sessionId: string;
      participantId: string;
      testMode: string;
      questionCount: number;
      timePerQuestion: number;
      exitControl?: boolean;
    };
    answers?: Array<{
      word: string;
      yourAnswer: string;
      correctAnswer: string;
      isCorrect: boolean;
    }>;
  };
  ContextFill: {
    setId: string;
    cardLimit?: number;
    /** Только эти слова (сессия набора); примеры ИИ тогда не дописываются */
    dueCardIds?: string[];
    session?: SessionRouteParams;
  };
  /** append — пришли с проверки по «+ Фото»: новые карточки дописать к черновику */
  /** newSet — набор ещё не создан (задание «Набор из фото», Start 3.5): setId '' */
  ImportFiles: {
    setId: string;
    append?: boolean;
    newSet?: { languageFrom: string; languageTo: string };
  };
  PreviewImport: {
    /** example/wordForm/wordType — у «незнакомых слов» из текста, confidence — неуверенно распознано */
    cards: Array<{
      front: string;
      back: string;
      example?: string;
      wordForm?: string;
      wordType?: 'noun' | 'verb' | 'adjective' | 'adverb' | 'other';
      confidence?: 'low';
    }>;
    suggestedTitle?: string;
    /** '' — создать новый набор */
    setId: string;
    /** Языки нового набора по умолчанию (ИИ определил, что слова на другом языке) */
    languageFrom?: string;
    languageTo?: string;
    /** Откуда слова нового набора: таблица без ИИ — 'file'; по умолчанию 'ai' (Teacher 31) */
    origin?: 'ai' | 'file';
    /** Чей черновик ИИ-импорта очистить после сохранения (по умолчанию — setId) */
    draftKey?: string;
  };
};

// ==================== MAIN TABS ====================

export type MainTabParamList = {
  /** from: 'widget' — открыто ссылкой виджета, главная запускает урок дня (plan/new/widgets.md, 0.3) */
  /**
   * openCourseId — главная на этом курсе, боковое меню открывается само (книга добавлена из
   * «Библиотеки», plan/new/center_books.md, этап 7)
   */
  Home: { from?: string; state?: string; family?: string; openCourseId?: string } | undefined;
  Library: undefined;
  TestTab: undefined;
  Statistics: undefined;
  Study: undefined;
  Profile: undefined;
};

// ==================== SCREEN PROPS ====================

// Root Stack
export type RootStackScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<
  RootStackParamList,
  T
>;

// Main Tabs
export type MainTabScreenProps<T extends keyof MainTabParamList> = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, T>,
  NativeStackScreenProps<RootStackParamList>
>;

// ==================== TYPE HELPERS ====================

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
