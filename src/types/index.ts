/**
 * Типы данных для флеш-карточек
 * @description Базовые интерфейсы для работы с карточками и наборами
 */

export * from './library';

// ==================== CARD TYPES ====================

/**
 * Оценка ответа пользователя
 * 1 - Не помню совсем (Again)
 * 2 - Сложно вспомнил (Hard)
 * 3 - Хорошо помню (Good)
 * 4 - Легко помню (Easy)
 */
export type Rating = 1 | 2 | 3 | 4;

/**
 * Статус изучения карточки
 * new - новая карточка, еще не изучалась
 * learning - в процессе первичного запоминания (шаги обучения)
 * relearning - переучивание (забыл карточку, нажал Again на young/mature)
 * young - выучил, но недавно (интервал < 21 дня)
 * mature - хорошо выучил (интервал >= 21 дня)
 */
export type CardStatus = 'new' | 'learning' | 'relearning' | 'young' | 'mature';

/**
 * Основная карточка
 */
export interface Card {
  id: string;
  setId: string;

  // Контент
  frontText: string;
  backText: string;
  example?: string;
  wordForm?: string;
  mnemonic?: string;
  wordType?: 'noun' | 'verb' | 'adjective' | 'adverb' | 'other';
  // Допустимы альтернативные поля для совместимости с API
  front?: string;
  back?: string;
  frontImage?: string;
  backImage?: string;
  frontAudio?: string;
  backAudio?: string;

  // Метаданные
  createdAt: number; // timestamp
  updatedAt: number;

  // SRS данные (упрощенная система)
  learningStep: number; // Текущий шаг обучения (0, 1, 2, 3...)
  nextReviewDate: number; // Timestamp следующего повторения
  lastReviewDate: number; // Timestamp последнего повторения
  status: CardStatus;
}

/**
 * Данные для создания новой карточки
 */
export interface CreateCardInput {
  setId: string;
  frontText: string;
  backText: string;
  example?: string;
  wordForm?: string;
  mnemonic?: string;
  wordType?: 'noun' | 'verb' | 'adjective' | 'adverb' | 'other';
  frontImage?: string;
  backImage?: string;
  frontAudio?: string;
  backAudio?: string;
}

/**
 * Данные для обновления карточки
 */
export interface UpdateCardInput {
  frontText?: string;
  backText?: string;
  example?: string;
  wordForm?: string;
  mnemonic?: string;
  wordType?: 'noun' | 'verb' | 'adjective' | 'adverb' | 'other';
  frontImage?: string;
  /** Убрать фото с карточки (plan/new/card_photos.md, Photo 3) */
  removeImage?: boolean;
  backImage?: string;
  /** Убрать фото оборота (plan/new/card_editor.md, Editor 4) */
  removeBackImage?: boolean;
  frontAudio?: string;
  backAudio?: string;
}

// ==================== CARD SET TYPES ====================

/**
 * Категория набора карточек
 */
export type SetCategory =
  | 'general'
  | 'travel'
  | 'food'
  | 'study'
  | 'work'
  | 'grammar'
  | 'custom'
  | 'languages'
  | 'science'
  | 'history'
  | 'math'
  | 'programming'
  | 'medicine'
  | 'geography'
  | 'art'
  | 'music'
  | 'other';

// ==================== COURSE TYPES ====================

/**
 * Курс (папка/контейнер для наборов карточек)
 */
export interface Course {
  id: string;
  title: string;
  createdAt: number;
  updatedAt?: number;
  // Поля для курсов учителя (у ученика)
  isStudentCourse?: boolean;
  teacherName?: string;
  ownerId?: string;
  /** Курс книги учебного центра: вся книга, юниты — наборы (plan/new/center_books.md, этап 7) */
  sourceBookId?: string;
}

/** Откуда набор (Teacher 31); нет — старый набор, значок общий */
export type SetOrigin = 'manual' | 'ai' | 'file' | 'library' | 'share';

/** Тип набора: язык (слова с переводом) или предмет (вопрос → ответ). Пусто = язык. */
export type SetKind = 'language' | 'subject';

/**
 * Набор карточек
 */
export interface CardSet {
  id: string;
  userId: string;
  courseId?: string | null; // ID курса, к которому принадлежит набор (null = глобальный)

  // Основная информация
  title: string;
  description?: string;
  category: SetCategory;
  tags: string[];
  icon?: string; // Emoji или имя иконки
  color?: string; // Цвет набора
  languageFrom?: string; // Язык лицевой стороны
  languageTo?: string; // Язык оборотной стороны
  origin?: SetOrigin; // Откуда набор (значок в списке); нет — старый набор
  kind?: SetKind; // Тип набора; нет — язык (isSubjectSet в src/utils/setKind.ts)

  // Метаданные
  createdAt: number;
  updatedAt: number;
  lastStudiedAt?: number;

  // Статистика (кешированные значения для быстрого отображения)
  cardCount: number;
  newCount: number; // Новые карточки
  learningCount: number; // В процессе изучения (шаги 1–2)
  youngCount?: number; // Знаю (шаги 3–4); нет — набор пришёл с сервера без разбивки
  matureCount?: number; // Выучено надолго (шаг 5+)
  reviewCount: number; // На повторении сегодня
  masteredCount: number; // Выученные

  // Флаги
  isPublic: boolean;
  isFavorite: boolean;
  isArchived: boolean;
  // Read-only набор учителя (для ученика)
  isReadOnly?: boolean;
  ownerCourseId?: string;
  isHiddenFromStudents?: boolean;
  // Официальный набор каталога книг (юнит учебника). Всегда read-only.
  isOfficial?: boolean;
  unitId?: string;
  unitNumber?: number;
  bookId?: string;
  bookTitle?: string;
  // Все курсы пользователя (свои и где он ученик), где этот юнит сейчас открыт — набор
  // показывается в каждом из них (courseId — только первый из них).
  officialCourseIds?: string[];
}

/**
 * Данные для создания нового набора
 */
export interface CreateSetInput {
  title: string;
  description?: string;
  category?: SetCategory;
  tags?: string[];
  icon?: string;
  color?: string;
  languageFrom?: string;
  languageTo?: string;
  kind?: SetKind;
  origin?: SetOrigin;
  isPublic?: boolean;
  courseId?: string | null; // ID курса, к которому принадлежит набор
}

/**
 * Данные для обновления набора
 */
export interface UpdateSetInput {
  title?: string;
  description?: string;
  category?: SetCategory;
  tags?: string[];
  icon?: string;
  color?: string;
  isPublic?: boolean;
  isFavorite?: boolean;
  isArchived?: boolean;
  languageFrom?: string;
  languageTo?: string;
  kind?: SetKind;
  courseId?: string | null;
  isHiddenFromStudents?: boolean;
}

// ==================== REVIEW TYPES ====================

/**
 * Лог изучения карточки
 */
export interface ReviewLog {
  id: string;
  cardId: string;
  setId: string;
  userId: string;

  rating: Rating;
  reviewDate: number;
  timeTaken: number; // Время на ответ в миллисекундах

  // Состояние до и после
  previousLearningStep: number;
  newLearningStep: number;
}

/**
 * Результат оценки карточки
 */
export interface ReviewResult {
  cardId: string;
  rating: Rating;
  nextReviewDate: number;
  newStatus: CardStatus;
  newLearningStep: number;
}

// ==================== STUDY SESSION TYPES ====================

/**
 * Режим изучения
 */
export type StudyMode = 'classic' | 'quiz' | 'write' | 'audio';

/**
 * Настройки сессии изучения
 */
export interface StudySessionConfig {
  setId: string;
  mode: StudyMode;

  // Лимиты
  newCardsLimit: number; // Макс новых карточек
  reviewCardsLimit: number; // Макс карточек на повторение

  // Порядок
  shuffleCards: boolean;
  prioritizeOverdue: boolean;

  // Таймер
  showTimer: boolean;
  timeLimit?: number; // В секундах
}

/**
 * Статус текущей сессии изучения
 */
export interface StudySession {
  id: string;
  setId: string;
  mode: StudyMode;
  startedAt: number;

  // Очередь карточек
  queue: string[]; // ID карточек в очереди
  currentIndex: number;

  // Статистика сессии
  totalCards: number;
  completedCards: number;
  correctAnswers: number;
  incorrectAnswers: number;

  // Временные метрики
  totalTimeSpent: number;
  averageTimePerCard: number;
}

// ==================== USER TYPES ====================

/**
 * Профиль пользователя
 */
export interface User {
  id: string;
  email: string;
  displayName?: string;
  avatarUrl?: string;

  createdAt: number;
  lastLoginAt: number;

  // Подписка
  isPremium: boolean;
  premiumExpiresAt?: number;
}

/**
 * Режим темы
 */
export type ThemeMode = 'light' | 'dark' | 'system';

/**
 * Настройки пользователя
 */
export interface UserSettings {
  // Изучение
  dailyNewCardsLimit: number;
  /** Урок дня: сколько новых слов добавлять в день (5 / 10 / 20) — plan/done/home_redesign.md, 1.5 */
  lessonNewPerDay: number;
  /** Виджет на экране блокировки (plan/new/widgets.md, 2.3): набор для слов; null — как в уроке дня */
  widgetSetId: string | null;
  /** auto — шаг 2+ иногда «перевод → слово»; forward — только «слово → перевод»; reverse — только наоборот */
  widgetDirection: 'auto' | 'forward' | 'reverse';
  /** Скрывать перевод, пока iPhone заблокирован */
  widgetHideAnswer: boolean;
  dailyReviewLimit: number;
  studyCardLimit: number | null; // null = все карты

  // Уведомления
  reminderEnabled: boolean;
  reminderTime?: string; // HH:mm

  // Внешний вид
  theme: ThemeMode;
  language: 'ru' | 'en';

  // Звук
  soundEnabled: boolean;
  hapticEnabled: boolean;

  // Режимы
  reverseCards: boolean;
  /** Сколько ещё сессий карточек показывать подсказку свайпа; 0 после первого свайпа (plan/done/card_rating.md) */
  swipeHintsLeft: number;
}

// ==================== STATISTICS TYPES ====================

/**
 * Дневная статистика
 */
export interface DailyStats {
  date: string; // YYYY-MM-DD

  cardsStudied: number;
  cardsNew: number;
  cardsReviewed: number;

  correctAnswers: number;
  incorrectAnswers: number;
  accuracy: number; // 0-100

  timeSpent: number; // В секундах
  streak: number; // Текущий streak на эту дату
}

/**
 * Общая статистика пользователя
 */
export interface UserStats {
  totalCards: number;
  totalSets: number;
  totalReviews: number;

  currentStreak: number;
  longestStreak: number;

  averageAccuracy: number;
  totalTimeSpent: number;

  // По дням (последние 30 дней)
  dailyStats: DailyStats[];
}
