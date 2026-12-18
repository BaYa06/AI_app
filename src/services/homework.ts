/**
 * Задания учителя (plan/done/teacher_cabinet.md, этап 2) — типы и чистые правила для экранов.
 *
 * «Сдано» — вариант Б: слово засчитано, когда ученик прошёл его в законченной сессии
 * «Изучить» / «Повторить». Задание сдано, когда засчитаны все слова и оценка ≥ порога.
 * Считает сервер (api/_homework.js); здесь — подписи, объём и план сессии по словам задания.
 */
import type { Card } from '@/types';
import { isCardWaitingReview } from './SRSService';
import { SESSION_NEW_WORDS, SESSION_REVIEW_MAX } from './LessonService';
import { pluralize } from '@/utils';

/** Задание глазами ученика (api/progress.js?action=my-homework) */
/**
 * Тип задания: выучить слова или повторить трудные (Teacher 43); нет поля — 'learn'.
 * 'worksheet' — тест с пропусками (plan/new/test_builder.md, Tests 15): слов нет, поле worksheet.
 */
export type HomeworkKind = 'learn' | 'review' | 'worksheet';

/** Тест с пропусками в списке заданий (api/_handlers/homework/student.js, worksheetInfo) */
export interface StudentWorksheetInfo {
  /** homework — со сроком; live — на уроке, dueAt — общий конец */
  mode: 'homework' | 'live';
  /** running — идёт; overdue — срок прошёл, сдать ещё можно; closed — закончен */
  status: 'running' | 'overdue' | 'closed';
  gaps: number;
  timeLimitMin: number | null;
  lang: 'en' | 'de' | null;
  /** Что видно после сдачи: балл и разбор / только балл / ничего до срока */
  reveal: 'full' | 'score' | 'none';
  /** Учитель увидит выходы из приложения */
  exitControl: boolean;
  /** null — ещё не начинал */
  attempt: { startedAt: string; deadlineAt: string | null } | null;
}

export interface StudentHomework {
  id: string;
  kind?: HomeworkKind;
  courseId: string;
  courseTitle: string;
  title: string;
  teacher: string;
  cardIds: string[];
  setIds: string[];
  /** Слов в задании (существующих) */
  words: number;
  creditedCardIds: string[];
  /** Засчитаны, но в последней сессии с ошибкой — «Путаешь», «Повторить N трудных» */
  wrongCardIds: string[];
  /** % верных по засчитанным словам; null — ещё ничего не засчитано */
  score: number | null;
  /** Порог, %; null — без порога */
  minScore: number | null;
  dueAt: string;
  createdAt: string;
  /** score: null — тест с «итогами после срока», срок ещё не прошёл (Tests 19) */
  submitted: { at: string; late: boolean; score: number | null; diamonds: number } | null;
  group: { assigned: number; submitted: number };
  /** Только у kind = 'worksheet' */
  worksheet?: StudentWorksheetInfo;
}

export const isWorksheet = (
  hw: Pick<StudentHomework, 'kind' | 'worksheet'>
): hw is StudentHomework & { worksheet: StudentWorksheetInfo } =>
  hw.kind === 'worksheet' && !!hw.worksheet;

/** Строка списка заданий курса у учителя (api/teacher.js?action=homework-list) */
export interface TeacherHomeworkSummary {
  id: string;
  title: string;
  kind?: 'learn' | 'review';
  words: number;
  dueAt: string;
  minScore: number | null;
  assignAll: boolean;
  createdAt: string;
  /** Отменено (Teacher 57); приходит только в истории, старый сервер поле не отдаёт */
  canceledAt?: string | null;
  assigned: number;
  submitted: number;
  /** В процессе: начали, но не сдали */
  started: number;
}

export type HomeworkStudentStatus = 'submitted' | 'in_progress' | 'not_started';

/** Ученик на экране сдачи (api/teacher.js?action=homework-status) */
export interface HomeworkStudentRow {
  id: string;
  displayName: string;
  lastActiveDate: string | null;
  status: HomeworkStudentStatus;
  credited: number;
  score: number | null;
  submittedAt: string | null;
  late: boolean;
  remindedAt: string | null;
  /** «Закреплено» — слов на «Знаю»; null — ещё не прошло 7 дней */
  fixed: number | null;
  /** Своя аватарка ученика (plan/new/avatar.md); старый сервер не отдаёт */
  avatarKey?: string | null;
}

export interface HomeworkStatusData {
  homework: {
    id: string;
    courseId: string;
    title: string;
    words: number;
    dueAt: string;
    minScore: number | null;
    createdAt: string;
    canceled: boolean;
    kind?: 'learn' | 'review';
    /** Слова задания (Teacher 39); старый сервер поле не отдаёт */
    cardIds?: string[];
  };
  students: HomeworkStudentRow[];
}

/** Ответ session-complete: какие задания сдались этой сессией */
export interface HomeworkSubmission {
  homeworkId: string;
  late: boolean;
  score: number;
  diamonds: number;
}

/** «3 трудных слова» */
export function hardWordsText(n: number): string {
  return `${n} ${pluralize(n, 'трудное слово', 'трудных слова', 'трудных слов')}`;
}

/** Порог по умолчанию и варианты в окне «Новое задание» (решение 4) */
export const DEFAULT_MIN_SCORE = 80;
export const MIN_SCORE_OPTIONS: Array<number | null> = [60, 70, 80, 90, null];
/** Больше — плашка «Много к сроку» в окне выбора слов (макет 11а) */
export const HOMEWORK_MANY_WORDS = 30;
/** «Взять 25» в плашке «Много к сроку» */
export const HOMEWORK_PART_WORDS = 25;
/** Объём: 5 слов и ~7 минут на сессию (план, «48 слов ≈ 10 сессий ≈ 70 мин») */
export const WORDS_PER_SESSION = 5;
export const MINUTES_PER_SESSION = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

export function homeworkVolume(words: number): { sessions: number; minutes: number } {
  const sessions = words > 0 ? Math.ceil(words / WORDS_PER_SESSION) : 0;
  return { sessions, minutes: sessions * MINUTES_PER_SESSION };
}

/** «≈ 10 сессий · ≈ 70 мин» */
export function homeworkVolumeText(words: number): string {
  const { sessions, minutes } = homeworkVolume(words);
  if (sessions === 0) return '';
  return `≈ ${sessions} ${pluralize(sessions, 'сессия', 'сессии', 'сессий')} · ≈ ${minutes} мин`;
}

const pad = (n: number) => (n < 10 ? `0${n}` : String(n));

/** «15.11.2026 20:00» — в часовом поясе устройства */
export function formatDue(due: string | number | Date): string {
  const d = new Date(due);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** «сегодня» / «завтра» / «через 3 дня» / «просрочено» — по календарным дням устройства */
export function dueRelative(due: string | number | Date, now: number = Date.now()): string {
  const t = new Date(due).getTime();
  if (t < now) return 'просрочено';
  const days = Math.round((startOfDay(t) - startOfDay(now)) / DAY_MS);
  if (days <= 0) return 'сегодня';
  if (days === 1) return 'завтра';
  return `через ${days} ${pluralize(days, 'день', 'дня', 'дней')}`;
}

/** Слов в день до срока (плашка «Много к сроку»): минимум 1 день */
export function wordsPerDay(words: number, due: string | number | Date, now = Date.now()): number {
  const days = Math.max(
    1,
    Math.round((startOfDay(new Date(due).getTime()) - startOfDay(now)) / DAY_MS)
  );
  return Math.ceil(words / days);
}

/** Сколько слов осталось засчитать (только существующие слова задания) */
export function homeworkLeft(hw: Pick<StudentHomework, 'words' | 'creditedCardIds'>): number {
  return Math.max(0, hw.words - hw.creditedCardIds.length);
}

/** Все слова засчитаны, но оценка ниже порога — нужно повторить трудные (решение 4) */
export function needsScoreRetry(hw: StudentHomework): boolean {
  return (
    !hw.submitted && homeworkLeft(hw) === 0 && hw.minScore !== null && (hw.score ?? 0) < hw.minScore
  );
}

/**
 * Активные задания ученика по порядку показа на главной: тест «на уроке», который идёт, — первым
 * (Tests 15), дальше по сроку. Сданное, закончившийся тест и тест неизвестного вида (старый кэш) — мимо.
 */
export function activeHomeworkQueue(list: StudentHomework[]): StudentHomework[] {
  const active = list.filter(
    (h) =>
      !h.submitted &&
      (h.kind !== 'worksheet' || (isWorksheet(h) && h.worksheet.status !== 'closed'))
  );
  const liveNow = (h: StudentHomework) =>
    isWorksheet(h) && h.worksheet.mode === 'live' && h.worksheet.status === 'running' ? 0 : 1;
  return [...active].sort(
    (a, b) => liveNow(a) - liveNow(b) || Date.parse(a.dueAt) - Date.parse(b.dueAt)
  );
}

/** Задание для карточки на главной — первое из очереди */
export function nearestActiveHomework(list: StudentHomework[]): StudentHomework | null {
  return activeHomeworkQueue(list)[0] ?? null;
}

/**
 * Строка под карточкой задания (Tests 23.1): остальные активные задания, чтобы тест не терялся
 * за словами с более ранним сроком. rest — очередь без показанного в карточке; пусто — null.
 * «Ещё: Тест «Perfekt» · завтра» / «Ещё 2 задания · ближайшее: Слова «Unit 3» · через 3 дня»
 */
export function moreHomeworkText(rest: StudentHomework[], now: number = Date.now()): string | null {
  const next = rest[0];
  if (!next) return null;
  const what = `${next.kind === 'worksheet' ? 'Тест' : 'Слова'} «${next.title}» · ${dueRelative(next.dueAt, now)}`;
  if (rest.length === 1) return `Ещё: ${what}`;
  return `Ещё ${rest.length} ${pluralize(rest.length, 'задание', 'задания', 'заданий')} · ближайшее: ${what}`;
}

export interface HomeworkSessionPlan {
  kind: 'learn' | 'review';
  cardIds: string[];
}

/**
 * Следующая сессия по словам задания. Дневной лимит новых слов здесь не действует (решение 1):
 * 1) трудные (засчитаны с ошибкой) или ученику пора их повторить — «Повторить», до 10;
 * 2) иначе незасчитанные слова — «Изучить», по 5 (новые первыми, в порядке задания).
 * Пусто — всё засчитано и трудных нет.
 */
export function buildHomeworkSessionPlan(
  hw: Pick<StudentHomework, 'cardIds' | 'creditedCardIds' | 'wrongCardIds' | 'kind'>,
  cards: Record<string, Card | undefined>,
  options: { prefer?: 'learn' | 'review'; now?: number } = {}
): HomeworkSessionPlan {
  const now = options.now ?? Date.now();
  const credited = new Set(hw.creditedCardIds);
  const wrong = new Set(hw.wrongCardIds);
  const existing = hw.cardIds.filter((id) => !!cards[id]);
  const left = existing.filter((id) => !credited.has(id));
  const review = existing.filter((id) => {
    const c = cards[id] as Card;
    return wrong.has(id) || (credited.has(id) && isCardWaitingReview(c, now));
  });
  const learn = (): HomeworkSessionPlan => {
    const step = (id: string) => (cards[id] as Card).learningStep || 0;
    const ordered = [...left].sort((a, b) => step(a) - step(b));
    return { kind: 'learn', cardIds: ordered.slice(0, SESSION_NEW_WORDS) };
  };
  const rev = (): HomeworkSessionPlan => ({
    kind: 'review',
    cardIds: review.slice(0, SESSION_REVIEW_MAX),
  });
  // «Повторить трудные» (Teacher 43): незасчитанные слова тоже идут сессией «Повторить»
  if (hw.kind === 'review') {
    const pool = [...left, ...review.filter((id) => credited.has(id))];
    return { kind: 'review', cardIds: pool.slice(0, SESSION_REVIEW_MAX) };
  }
  if (options.prefer === 'learn' && left.length > 0) return learn();
  if (review.length > 0) return rev();
  if (left.length > 0) return learn();
  return { kind: 'review', cardIds: [] };
}

/** Пуши о новом задании (Tests 84): пришёл, пока приложение открыто, — перечитать список */
export const HOMEWORK_PUSH_TYPES = ['homework_assigned', 'worksheet_assigned'] as const;

export function isHomeworkPush(data: Record<string, string> | undefined): boolean {
  return !!data && (HOMEWORK_PUSH_TYPES as readonly string[]).includes(data.type);
}

/**
 * Тест на уроке идёт в другом курсе (Tests 84): карточка на главной показывает его, даже если
 * выбран другой курс, — иначе ученик не видит урок, пока не переключит курс.
 */
export function liveLessonElsewhere(
  list: StudentHomework[],
  activeCourseId: string | null
): StudentHomework | null {
  return (
    activeHomeworkQueue(list).find(
      (h) =>
        h.courseId !== activeCourseId &&
        isWorksheet(h) &&
        h.worksheet.mode === 'live' &&
        h.worksheet.status === 'running'
    ) ?? null
  );
}
