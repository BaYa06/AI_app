/**
 * Подписи вкладки «Материалы» (plan/new/web_redesign.md, WebUI 6) — чистые функции под тесты.
 */
import { pluralize } from '@/utils';
import type { OwnSet, SetStat } from '../data/materials';

export function wordsLabel(n: number): string {
  return `${n} ${pluralize(n, 'слово', 'слова', 'слов')}`;
}

/**
 * Кто учит набор: «учат 38 из 40 · прошли 31». Без учеников в курсе — null (нечего считать),
 * никто не начинал — «пока никто не начал».
 */
export function studyLine(stat: SetStat | undefined, studentsTotal: number | null): string | null {
  if (!studentsTotal) return null;
  if (!stat || stat.studentsStarted === 0) return 'пока никто не начал';
  const started = Math.min(stat.studentsStarted, studentsTotal);
  const parts = [`учат ${started} из ${studentsTotal}`];
  if (stat.studentsCompleted > 0) parts.push(`прошли ${stat.studentsCompleted}`);
  return parts.join(' · ');
}

/** Доля учеников, которые начали набор, 0–100 — для полоски */
export function startedPct(stat: SetStat | undefined, studentsTotal: number | null): number {
  if (!stat || !studentsTotal) return 0;
  return Math.max(0, Math.min(100, Math.round((stat.studentsStarted / studentsTotal) * 100)));
}

export function openUnitsLabel(open: number, total: number): string {
  return `открыто ${open} из ${total}`;
}

export type SetRow = {
  id: string;
  course_id: string | null;
  title: string | null;
  total_cards: number | string | null;
  is_hidden_from_students: boolean | null;
  created_at: string;
};

/** Свои наборы курса из строк loadSets — новые сверху, скрытые тоже (чистая функция) */
export function ownSetsOfCourse(rows: SetRow[], courseId: string): OwnSet[] {
  return rows
    .filter((r) => r.course_id === courseId)
    .map((r) => ({
      id: r.id,
      title: r.title || 'Без названия',
      totalCards: Number(r.total_cards) || 0,
      hidden: !!r.is_hidden_from_students,
      createdAt: new Date(r.created_at).getTime() || 0,
    }))
    .sort((a, b) => b.createdAt - a.createdAt);
}
