/**
 * Тест с пропусками у ученика (plan/new/test_builder.md, этап 4): типы ответа сервера
 * (api/_handlers/worksheet/student.js) и чистые правила экрана. Проверяет ответы сервер —
 * в телефоне верных ответов нет (studentView).
 */
import { pluralize } from '@/utils';

/** Пропуск в предложении: «пишет» или «выбор» (варианты уже в порядке ученика) */
export type ViewGap =
  | { gap: string; kind: 'write' }
  | { gap: string; kind: 'choice'; options: { i: number; text: string }[] };
export type ViewPart = string | ViewGap;

export interface ViewItem {
  id: string;
  hint?: string;
  parts: ViewPart[];
}
export interface ViewExercise {
  id: string;
  title: string;
  instruction: string;
  items: ViewItem[];
}
export interface WorksheetView {
  id: string;
  exercises: ViewExercise[];
}

/** Ответы: «пишет» — текст, «выбор» — исходный номер варианта */
export type WorksheetAnswers = Record<string, string | number>;

export interface WorksheetSession {
  attempt: {
    variant: string;
    startedAt: string;
    deadlineAt: string | null;
    submittedAt: string | null;
    answers: WorksheetAnswers;
    awayCount: number;
  };
  test: {
    title: string;
    lang: 'en' | 'de' | null;
    mode: 'homework' | 'live';
    dueAt: string;
    reveal: 'full' | 'score' | 'none';
    exitControl: boolean;
    gaps: number;
    /** null — тест уже сдан */
    view: WorksheetView | null;
  };
  serverNow: string;
}

export const isViewGap = (p: ViewPart): p is ViewGap => typeof p !== 'string';

/** Ответ worksheet-submit (Tests 18) */
export interface WorksheetSubmitResult {
  submitted: true;
  /** Сервер сдал раньше (время вышло, учитель закончил урок) */
  already: boolean;
  reveal: 'full' | 'score' | 'none';
  /** null — учитель скрыл итоги до срока */
  score: number | null;
  late: boolean;
  diamonds: number;
  /** Можно пройти ещё раз */
  retake: boolean;
}

/** Пропуск по порядку: номер (1…), где стоит, вид */
export interface GapRef {
  gap: ViewGap;
  number: number;
  exercise: number;
  item: number;
}

/** Все пропуски варианта по порядку — нумерация как у учителя (сквозная) */
export function listViewGaps(view: WorksheetView): GapRef[] {
  const out: GapRef[] = [];
  view.exercises.forEach((ex, e) =>
    ex.items.forEach((it, i) =>
      it.parts.forEach((p) => {
        if (isViewGap(p)) out.push({ gap: p, number: out.length + 1, exercise: e, item: i });
      })
    )
  );
  return out;
}

/** Заполнен ли пропуск: пустая строка и пробелы — нет */
export const isFilled = (v: string | number | undefined): boolean =>
  typeof v === 'number' || (typeof v === 'string' && v.trim() !== '');

export function filledCount(view: WorksheetView, answers: WorksheetAnswers): number {
  return listViewGaps(view).filter((g) => isFilled(answers[g.gap.gap])).length;
}

/** Следующий пустой пропуск после gapId (по кругу); все заполнены — null */
export function nextEmptyGap(
  view: WorksheetView,
  answers: WorksheetAnswers,
  gapId: string | null
): GapRef | null {
  const all = listViewGaps(view);
  const from = gapId ? all.findIndex((g) => g.gap.gap === gapId) : -1;
  for (let k = 1; k <= all.length; k++) {
    const g = all[(from + k) % all.length];
    if (g.gap.gap !== gapId && !isFilled(answers[g.gap.gap])) return g;
  }
  return null;
}

/** Вставить символ (ä ö ü ß) на место курсора/выделения; → новый текст и позиция курсора */
export function insertAt(
  text: string,
  selection: { start: number; end: number } | null,
  insert: string
): { text: string; cursor: number } {
  const start = Math.max(0, Math.min(selection?.start ?? text.length, text.length));
  const end = Math.max(start, Math.min(selection?.end ?? start, text.length));
  return { text: text.slice(0, start) + insert + text.slice(end), cursor: start + insert.length };
}

/**
 * Ответы при входе: с сервера и неотправленные из телефона. Локальные новее (сервер получает их
 * раз в 5 с), поэтому побеждают; пустая локальная строка — тоже ответ (ученик стёр).
 */
export function mergeAnswers(
  server: WorksheetAnswers,
  local: WorksheetAnswers | undefined
): WorksheetAnswers {
  const out: WorksheetAnswers = { ...server };
  for (const [k, v] of Object.entries(local || {})) {
    if (isFilled(v)) out[k] = v;
    else delete out[k];
  }
  return out;
}

/** Только непустые ответы — так шлём на сервер */
export function compactAnswers(answers: WorksheetAnswers): WorksheetAnswers {
  return Object.fromEntries(Object.entries(answers).filter(([, v]) => isFilled(v)));
}

/** Секунд до конца попытки по серверным часам; null — без ограничения */
export function secondsLeft(
  deadlineAt: string | null,
  now: number,
  offsetMs: number
): number | null {
  if (!deadlineAt) return null;
  return Math.max(0, Math.floor((Date.parse(deadlineAt) - (now + offsetMs)) / 1000));
}

/** Окно «Сдать тест?»: сколько пропусков пустые */
export function submitConfirm(empty: number): { title: string; message: string } {
  if (empty === 0) {
    return {
      title: 'Сдать тест?',
      message: 'Все пропуски заполнены. Исправить после сдачи не получится.',
    };
  }
  return {
    title: `Осталось ${empty} ${pluralize(empty, 'пустой пропуск', 'пустых пропуска', 'пустых пропусков')}`,
    message: 'Пустой пропуск — это ноль баллов. Сдать тест сейчас?',
  };
}
