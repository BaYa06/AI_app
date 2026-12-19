/**
 * Цветовая палитра приложения
 * @description Цвета для светлой и темной темы
 */

export const colors = {
  light: {
    // Основные
    primary: '#6467F2',
    primaryPressed: '#4F46E5', // нажатая главная кнопка
    primaryFill: '#6467F2', // заливка главных кнопок
    onPrimary: '#FFFFFF', // текст и иконки на primaryFill
    primaryLight: '#818CF8',
    primaryDark: '#4F46E5',
    secondary: '#8B5CF6',

    // Семантические: заливка (фон, иконка, прогресс)
    success: '#10B981',
    warning: '#F59E0B',
    error: '#EF4444',
    info: '#3B82F6',
    // Семантические: текст на фоне (контраст ≥ 4,5)
    successText: '#047857',
    warningText: '#B45309',
    errorText: '#DC2626',

    // Задание учителя (plan/done/teacher_cabinet.md, этап 2): рамка, полоска, фон alpha 10
    homework: '#F59E0B',
    homeworkText: '#B45309', // «до: …», подписи задания (контраст ≥ 4,5)
    homeworkFill: '#B45309', // заливка под белый текст и иконку (аватар учителя, значок набора)

    // Фон
    background: '#FFFFFF',
    surface: '#FFFFFF',
    surfaceMuted: '#F1F5F9', // чипы, «назад», поиск, неактивные элементы
    surfaceVariant: '#F3F4F6', // вложенные блоки внутри карточек

    // Текст
    textPrimary: '#111827',
    textSecondary: '#6B7280',
    textTertiary: '#8A8F99', // только плейсхолдеры, неактивное, мелкие мета-данные
    textInverse: '#FFFFFF',

    // Границы
    border: '#dbdbe6',
    borderLight: '#F3F4F6',

    // Карточки SRS
    cardNew: '#3B82F6', // Синий - новые
    cardLearning: '#F59E0B', // Желтый - изучаются
    cardReview: '#EF4444', // Красный - на повторение
    cardMastered: '#10B981', // Зеленый - выучены

    // Статус слова: кружок у карточки и полоска набора (plan/new/word_status_colors.md)
    statusLearning: '#F59E0B', // шаги 1–2: фон, рамка, сегмент полоски
    statusLearningInk: '#D97706', // галочка learning — #F59E0B на белом почти не виден
    statusYoung: '#10B981', // шаги 3–4
    statusMature: '#6467F2', // шаг 5+ — фирменный

    // Оценки
    ratingAgain: '#EF4444',
    ratingHard: '#F59E0B',
    ratingGood: '#10B981',
    ratingEasy: '#3B82F6',

    // Игровые
    streak: '#F97316', // серия
    diamond: '#10B981', // алмазы
    star: '#F59E0B', // звёзды оценки, золото в рейтинге
    silver: '#8A94A6', // серебро (2-е место)
    bronze: '#C2703D', // бронза (3-е место)
    // Мини-игры на главной — заливка карточек под белый текст (контраст ≥ 5,3)
    gameViolet: '#7C3AED', // «Быстрый раунд»
    gameRose: '#BE123C', // «Снайпер»
    gameTeal: '#0E7490', // «Вспомни забытое»
    gameGreen: '#047857', // выполненная мини-игра
    like: '#EC4899', // лайки в библиотеке

    // Overlay
    overlay: 'rgba(0, 0, 0, 0.5)',

    // Тени
    shadow: 'rgba(0, 0, 0, 0.1)',
  },

  dark: {
    // Основные
    primary: '#818CF8',
    primaryPressed: '#6366F1',
    primaryFill: '#6366F1', // #818CF8 слишком светлый под белый текст (2,98) — заливаем #6366F1 (4,47)
    onPrimary: '#FFFFFF',
    primaryLight: '#A5B4FC',
    primaryDark: '#6366F1',
    secondary: '#A78BFA',

    // Семантические: заливка
    success: '#34D399',
    warning: '#FBBF24',
    error: '#F87171',
    info: '#60A5FA',
    // Семантические: текст на фоне
    successText: '#34D399',
    warningText: '#FBBF24',
    errorText: '#F87171',

    // Задание учителя
    homework: '#FBBF24',
    homeworkText: '#FBBF24',
    homeworkFill: '#B45309', // белый текст на #FBBF24 нечитаем — заливка та же, что в светлой

    // Фон — поверхности сплошные, чтобы окно поверх окна не «грязнело»
    background: '#101122',
    surface: '#1A1B30',
    surfaceMuted: '#232540',
    surfaceVariant: '#2A2C47',

    // Текст
    textPrimary: '#F9FAFB',
    textSecondary: '#9CA3AF',
    textTertiary: '#8A8F99',
    textInverse: '#111827',

    // Границы
    border: 'rgba(255, 255, 255, 0.1)',
    borderLight: '#4B5563',

    // Карточки SRS
    cardNew: '#60A5FA',
    cardLearning: '#FBBF24',
    cardReview: '#F87171',
    cardMastered: '#34D399',

    // Статус слова
    statusLearning: '#FBBF24',
    statusLearningInk: '#FBBF24',
    statusYoung: '#34D399',
    statusMature: '#818CF8',

    // Оценки
    ratingAgain: '#F87171',
    ratingHard: '#FBBF24',
    ratingGood: '#34D399',
    ratingEasy: '#60A5FA',

    // Игровые
    streak: '#F97316',
    diamond: '#10B981',
    star: '#F59E0B',
    silver: '#8A94A6',
    bronze: '#C2703D',
    gameViolet: '#7C3AED',
    gameRose: '#BE123C',
    gameTeal: '#0E7490',
    gameGreen: '#047857',
    like: '#F472B6',

    // Overlay
    overlay: 'rgba(0, 0, 0, 0.7)',

    // Тени
    shadow: 'rgba(0, 0, 0, 0.3)',
  },
} as const;

export type ColorToken = keyof typeof colors.light;
export type ColorScheme = Record<ColorToken, string>;
export type ThemeMode = 'light' | 'dark';

/** Три допустимые ступени прозрачности подложек (брендбук, 2.1). */
export type AlphaStep = 10 | 20 | 40;
const ALPHA_HEX: Record<AlphaStep, string> = { 10: '1A', 20: '33', 40: '66' };

/**
 * Цвет токена с прозрачностью 10 / 20 / 40 % — вместо `color + '15'`.
 * @example alpha(colors.primary, 10) // фон иконки, выделенная строка
 */
export function alpha(color: string, step: AlphaStep): string {
  const hex = color.trim();
  if (/^#[0-9a-f]{3}$/i.test(hex)) {
    const r = hex[1],
      g = hex[2],
      b = hex[3];
    return `#${r}${r}${g}${g}${b}${b}${ALPHA_HEX[step]}`;
  }
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(hex)) {
    return hex.slice(0, 7) + ALPHA_HEX[step];
  }
  const rgb = hex.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgb) {
    return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${step / 100})`;
  }
  return color;
}

// Accent colors for deck icons — consistently assigned by deck ID
export const DECK_ACCENT_COLORS = [
  '#FF6B6B', // coral
  '#F97316', // orange
  '#F59E0B', // amber
  '#10B981', // emerald
  '#0EA5E9', // sky
  '#8B5CF6', // violet
  '#EC4899', // pink
  '#14B8A6', // teal
] as const;

/** Returns a stable accent color for a given deck id or index */
export function getDeckAccentColor(idOrIndex: string | number): string {
  if (typeof idOrIndex === 'number') {
    return DECK_ACCENT_COLORS[idOrIndex % DECK_ACCENT_COLORS.length];
  }
  let hash = 0;
  for (let i = 0; i < idOrIndex.length; i++) {
    hash = (hash * 31 + idOrIndex.charCodeAt(i)) >>> 0;
  }
  return DECK_ACCENT_COLORS[hash % DECK_ACCENT_COLORS.length];
}

/**
 * Цвета заставки (LoadingSplash) — не зависят от темы и совпадают с LaunchScreen.storyboard
 * и windowBackground на Android (макет plan/ideas/Splash-html)
 */
export const SPLASH_COLORS = {
  background: '#6467F2',
  cardBack: '#A5A8F7', // задняя карточка логотипа
  cardFront: '#FFFFFF', // передняя карточка и надпись «flashly»
  letter: '#5B4FD6', // буква F
  accent: '#F59E0B', // полоска на букве F
  hat: '#E11D48', // новогодняя шапка на логотипе (до январского релиза)
  hatEdge: '#E0E1FD', // контур белого отворота шапки
} as const;

/**
 * Веб-кабинет учителя: палитра в духе Apple (plan/new/web_redesign.md, WebUI 1).
 * Только для entry `teach` — приложение остаётся на своей палитре. Ставится до первой отрисовки
 * через applyPalette (src/web/theme.ts). Остальные токены (карточки SRS, игры) — общие.
 */
export const teachColors: Record<ThemeMode, Partial<ColorScheme>> = {
  light: {
    primary: '#0071E3', // кнопки, выбранное, ссылки-кнопки (белый на нём 4,7:1)
    primaryPressed: '#0062C4',
    primaryFill: '#0071E3',
    onPrimary: '#FFFFFF',
    primaryLight: '#409CFF',
    primaryDark: '#0062C4',
    secondary: '#5856D6',
    success: '#34C759',
    warning: '#FF9F0A',
    error: '#FF3B30',
    info: '#007AFF',
    successText: '#1F7A35',
    warningText: '#C93400',
    errorText: '#D70015',
    homework: '#FF9F0A',
    homeworkText: '#C93400',
    homeworkFill: '#C93400',
    background: '#F5F5F7', // фон страницы; блоки на нём — белые
    surface: '#FFFFFF',
    surfaceMuted: '#EEEEF0', // вторичная кнопка, фильтры, поиск, сегменты
    surfaceVariant: '#F5F5F7',
    textPrimary: '#1D1D1F',
    textSecondary: '#6E6E73',
    textTertiary: '#86868B',
    border: '#D2D2D7',
    borderLight: '#E5E5EA',
    statusMature: '#5856D6',
    shadow: 'rgba(0, 0, 0, 0.06)',
  },
  dark: {
    primary: '#409CFF', // на тёмном фоне текст-ссылка светлее; заливка кнопки — primaryFill
    primaryPressed: '#0062C4',
    primaryFill: '#0071E3',
    onPrimary: '#FFFFFF',
    primaryLight: '#64B0FF',
    primaryDark: '#0071E3',
    secondary: '#5E5CE6',
    success: '#30D158',
    warning: '#FF9F0A',
    error: '#FF453A',
    info: '#0A84FF',
    successText: '#30D158',
    warningText: '#FFB340',
    errorText: '#FF6961',
    homework: '#FF9F0A',
    homeworkText: '#FFB340',
    homeworkFill: '#C93400',
    background: '#000000',
    surface: '#1C1C1E',
    surfaceMuted: '#2C2C2E',
    surfaceVariant: '#2C2C2E',
    textPrimary: '#F5F5F7',
    textSecondary: '#A1A1A6',
    textTertiary: '#8E8E93',
    textInverse: '#1D1D1F',
    border: '#38383A',
    borderLight: '#2C2C2E',
    statusMature: '#5E5CE6',
    shadow: 'rgba(0, 0, 0, 0.4)',
  },
};

/**
 * Цвет со смыслом в кабинете: квадраты разделов меню (как в Настройках), цвет курса по порядку
 * (как списки в Напоминаниях), иконка типа вопросов у теста. Под белую иконку, в обеих темах.
 */
export const teachAccents = {
  nav: {
    today: '#007AFF',
    library: '#FF9500',
    tests: '#34C759',
    exams: '#FF3B30',
    notifications: '#FF2D55',
  },
  course: ['#5856D6', '#FF9500', '#30B0C7', '#FF2D55', '#34C759', '#AF52DE', '#007AFF'],
  question: {
    choice: '#007AFF',
    gaps: '#5856D6',
    audio: '#FF2D55',
    text: '#FF9500',
    match: '#30B0C7',
    dialog: '#AF52DE',
    image: '#34C759',
    order: '#FF9F0A',
    tf: '#8E8E93',
  },
} as const;

/** Заменить значения токенов темы до первой отрисовки (только отдельный entry, см. teachColors) */
export function applyPalette(mode: ThemeMode, values: Partial<ColorScheme>): void {
  Object.assign(colors[mode] as Record<string, string>, values);
}
