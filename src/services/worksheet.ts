/**
 * Тест с пропусками у ученика (plan/new/test_builder.md, этап 4): типы ответа сервера
 * (api/_handlers/worksheet/student.js) и чистые правила экрана. Проверяет ответы сервер —
 * в телефоне верных ответов нет (studentView).
 */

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
