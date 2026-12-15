/**
 * «Выдать тест» (plan/new/test_builder.md, Tests 12, решения 16–17): форма, проверки, тексты.
 * Те же пределы, что у сервера (api/_worksheet/settings.js). Чистые функции — проверяются тестами.
 */
import { pluralize } from '@/utils';
import type { AssignInput, IssueMode, Reveal } from '../data/worksheet';
import { TIME_LIMIT_MAX, TIME_LIMIT_MIN } from './model';

export type AssignForm = {
  mode: IssueMode;
  /** Ограничить время у задания со сроком (на уроке время есть всегда) */
  timed: boolean;
  minutes: number | null;
  variants: string; // 'random' | 'A' | …
  pickAll: boolean;
  picked: string[];
  due: Date;
  reveal: Reveal;
  retake: boolean;
  exitControl: boolean;
};

export const REVEAL_OPTIONS: { key: Reveal; label: string; note: string }[] = [
  { key: 'full', label: 'Балл и разбор', note: 'Свои ответы и верные — сразу после сдачи' },
  { key: 'score', label: 'Только балл', note: 'Без верных ответов: тест можно дать другой группе' },
  { key: 'none', label: 'Только «Сдано»', note: 'Итоги покажешь сам на уроке' },
];

/** «12» → 12; пусто, дробь и вне 1–180 — null */
export function parseMinutes(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,3}$/.test(t)) return null;
  const n = Number(t);
  return n >= TIME_LIMIT_MIN && n <= TIME_LIMIT_MAX ? n : null;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const clock = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Что мешает выдать, или null */
export function assignProblem(
  f: AssignForm,
  ctx: { students: number; errors: number; now: Date }
): string | null {
  if (ctx.errors > 0) return 'Сначала исправь ошибки в тесте';
  if (ctx.students === 0) return 'В курсе пока нет учеников';
  if (!f.pickAll && f.picked.length === 0) return 'Отметь хотя бы одного ученика';
  if ((f.mode === 'live' || f.timed) && f.minutes === null) {
    return `Время на тест — от ${TIME_LIMIT_MIN} до ${TIME_LIMIT_MAX} минут`;
  }
  if (f.mode === 'homework' && f.due.getTime() <= ctx.now.getTime()) {
    return 'Срок уже прошёл — выбери другой';
  }
  return null;
}

export function toAssignInput(worksheetId: string, f: AssignForm): AssignInput {
  const timeLimitMin = f.mode === 'live' || f.timed ? f.minutes : null;
  return {
    worksheetId,
    mode: f.mode,
    ...(f.mode === 'homework' ? { dueAt: f.due.toISOString() } : {}),
    timeLimitMin,
    variants: f.variants,
    reveal: f.reveal,
    retake: f.retake,
    exitControl: f.exitControl,
    userIds: f.pickAll ? null : f.picked,
  };
}

export function assignButtonText(mode: IssueMode, students: number): string {
  const who = `${students} ${pluralize(students, 'ученику', 'ученикам', 'ученикам')}`;
  return mode === 'live' ? `Начать тест · ${who}` : `Выдать ${who}`;
}

/** Сводка справа: «На уроке · 20 мин · конец в 14:35 · варианты A и B поровну» */
export function assignSummary(f: AssignForm, ctx: { now: Date; variantIds: string[] }): string[] {
  const lines: string[] = [];
  if (f.mode === 'live') {
    lines.push('На уроке, все начинают сейчас');
    if (f.minutes) {
      lines.push(
        `${f.minutes} мин · общий конец в ${clock(new Date(ctx.now.getTime() + f.minutes * 60000))}`
      );
    }
  } else {
    lines.push('Задание: каждый проходит, когда удобно');
    lines.push(f.timed && f.minutes ? `${f.minutes} мин с момента начала` : 'Время не ограничено');
  }
  if (ctx.variantIds.length > 1) {
    lines.push(
      f.variants === 'random'
        ? `Варианты ${ctx.variantIds.join(', ')} — поровну`
        : `Всем вариант ${f.variants}`
    );
  }
  return lines;
}

/** Ошибка сервера (reason) → текст */
export function assignErrorText(reason: string | undefined): string | null {
  switch (reason) {
    case 'content':
      return 'В тесте есть ошибки. Открой редактор и исправь их.';
    case 'timeLimitMin':
      return `Время на тест — от ${TIME_LIMIT_MIN} до ${TIME_LIMIT_MAX} минут.`;
    case 'dueAt':
      return 'Срок — в будущем и не дальше чем через полгода.';
    case 'userIds':
      return 'Кого-то из учеников уже нет в курсе. Обнови страницу.';
    case 'variants':
      return 'Такого варианта в тесте нет. Обнови страницу.';
    default:
      return null;
  }
}
