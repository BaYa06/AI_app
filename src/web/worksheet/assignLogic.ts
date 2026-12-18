/**
 * «Выдать тест» (plan/new/test_builder.md, Tests 12, решения 16–17): форма, проверки, тексты.
 * Те же пределы, что у сервера (api/_worksheet/settings.js). Чистые функции — проверяются тестами.
 */
import { pluralize } from '@/utils';
import type { AssignInput, IssueMode, Reveal, WorksheetIssue } from '../data/worksheet';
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
  /** «Выход завершает тест» (Tests 28): только на уроке, вместе с exitControl */
  exitLock: boolean;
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
  ctx: {
    /** Учеников в группе; null — групп несколько, считает сервер */
    students: number | null;
    errors: number;
    now: Date;
    groups?: number;
    /** Сроки групп (Tests 26), если групп несколько */
    dues?: Date[];
  }
): string | null {
  const groups = ctx.groups ?? 1;
  if (ctx.errors > 0) return 'Сначала исправь ошибки в тесте';
  if (groups === 0) return 'Выбери группу';
  if (groups > MAX_GROUPS) return `Не больше ${MAX_GROUPS} групп за раз`;
  if (f.mode === 'live' && groups > 1) return 'На уроке тест пишет одна группа — выбери одну';
  if (ctx.students === 0) return 'В курсе пока нет учеников';
  if (groups === 1 && !f.pickAll && f.picked.length === 0) {
    return 'Отметь хотя бы одного ученика';
  }
  if ((f.mode === 'live' || f.timed) && f.minutes === null) {
    return `Время на тест — от ${TIME_LIMIT_MIN} до ${TIME_LIMIT_MAX} минут`;
  }
  if (f.mode === 'homework') {
    const dues = ctx.dues?.length ? ctx.dues : [f.due];
    if (dues.some((d) => d.getTime() <= ctx.now.getTime())) {
      return 'Срок уже прошёл — выбери другой';
    }
  }
  return null;
}

/** Сколько групп можно выдать за раз (как у сервера, MAX_GROUPS в worksheet/teacher.js) */
export const MAX_GROUPS = 10;

/** С какими группами открыть страницу: ?courseId=, иначе курс теста, иначе единственный курс */
export function initialGroups(
  queryCourseId: string | null,
  worksheetCourseId: string | null,
  courseIds: string[]
): string[] {
  for (const id of [queryCourseId, worksheetCourseId]) {
    if (id && courseIds.includes(id)) return [id];
  }
  return courseIds.length === 1 ? [courseIds[0]] : [];
}

/** Группы, которые уже писали тест, кроме выбранных: «у них могли остаться ответы» */
export function earlierGroups(issues: WorksheetIssue[] | undefined, selected: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const i of issues ?? []) {
    if (i.status === 'canceled' || !i.courseId || selected.includes(i.courseId)) continue;
    if (seen.has(i.courseId)) continue;
    seen.add(i.courseId);
    out.push(i.courseTitle ?? 'другая группа');
  }
  return out;
}

/**
 * Одна группа — courseId (+ ученики на выбор); несколько — groups, у каждой свой срок
 * (dues[courseId], иначе общий).
 */
export function toAssignInput(
  worksheetId: string,
  f: AssignForm,
  groups: string[] = [],
  dues: Record<string, Date> = {}
): AssignInput {
  const timeLimitMin = f.mode === 'live' || f.timed ? f.minutes : null;
  const common = {
    worksheetId,
    mode: f.mode,
    timeLimitMin,
    variants: f.variants,
    reveal: f.reveal,
    retake: f.retake,
    exitControl: f.exitControl,
    exitLock: f.mode === 'live' && f.exitControl && f.exitLock,
  };
  if (groups.length > 1) {
    return {
      ...common,
      userIds: null,
      groups: groups.map((courseId) => ({
        courseId,
        ...(f.mode === 'homework' ? { dueAt: (dues[courseId] ?? f.due).toISOString() } : {}),
      })),
    };
  }
  return {
    ...common,
    ...(groups[0] ? { courseId: groups[0] } : {}),
    ...(f.mode === 'homework' ? { dueAt: f.due.toISOString() } : {}),
    userIds: f.pickAll ? null : f.picked,
  };
}

/** students — сколько учеников в одной группе; при нескольких группах — их число */
export function assignButtonText(mode: IssueMode, students: number, groups = 1): string {
  if (groups > 1) {
    return `Выдать ${groups} ${pluralize(groups, 'группе', 'группам', 'группам')}`;
  }
  const who = `${students} ${pluralize(students, 'ученику', 'ученикам', 'ученикам')}`;
  return mode === 'live' ? `Начать тест · ${who}` : `Выдать ${who}`;
}

/**
 * Защита теста (Tests 86–90) включена всегда — учителю честно, где она работает: Android
 * закрывает кадр, iPhone прячет тест при записи и сообщает о скриншоте, браузер — ничего.
 */
export const SCREEN_GUARD_NOTE =
  'Скриншоты и запись экрана: на Android кадр будет чёрным, на iPhone запись прячет тест, а о скриншоте вы узнаете в итогах. В браузере их не запретить. Разбор ученик видит один раз — сразу после сдачи.';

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
    if (f.exitControl && f.exitLock) {
      lines.push('Вышел из приложения дольше 3 секунд — тест для него закончится');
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
    case 'liveOnly':
      return 'В тесте есть аудио «На уроке включаю сам» — такой тест выдаётся только «На уроке». Выключи настройку в редакторе, чтобы задать на дом.';
    default:
      return null;
  }
}
