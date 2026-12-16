/**
 * «Сравнить группы» (plan/new/test_builder.md, Tests 27): тексты и цвета. Чистые функции.
 */
import { pluralize } from '@/utils';
import type { CompareCell, CompareGap, CompareGroup } from '../data/worksheet';

/** Цвет доли ошибок: от 50 % — трудно, от 25 % — средне, ниже — легко */
export function errorTone(pct: number): 'error' | 'warning' | 'success' {
  if (pct >= 50) return 'error';
  if (pct >= 25) return 'warning';
  return 'success';
}

/** «сдали 9 из 12» */
export function submittedText(g: CompareGroup): string {
  return `сдали ${g.submitted} из ${g.assigned}`;
}

/** Ячейка таблицы: «64 %», «мало работ» или «—» (пропуска в той выдаче не было) */
export function cellText(cell: CompareCell | undefined): string {
  if (cell === undefined) return '—';
  if (cell === null) return 'мало работ';
  return `${cell.errorPct} %`;
}

/** Есть что сравнивать: две группы и больше */
export function canCompare(groups: CompareGroup[]): boolean {
  return groups.length >= 2;
}

export function everywhere(gaps: CompareGap[]): CompareGap[] {
  return gaps.filter((g) => g.kind === 'everywhere');
}

export function onlyOne(gaps: CompareGap[]): CompareGap[] {
  return gaps.filter((g) => g.kind === 'one');
}

/** Вывод под заголовком: что повторить со всеми, а что — с одной группой */
export function compareHeadline(gaps: CompareGap[], groups: CompareGroup[]): string {
  const all = everywhere(gaps).length;
  const one = onlyOne(gaps).length;
  // Есть сборка — считаем «вопросы», иначе по-старому «пропуски» (Tests 33)
  const word = (n: number) =>
    gaps.some((g) => g.unit === 'order')
      ? pluralize(n, 'вопрос', 'вопроса', 'вопросов')
      : pluralize(n, 'пропуск', 'пропуска', 'пропусков');
  if (!groups.some((g) => g.submitted > 0)) return 'Сравнение появится, когда группы сдадут тест.';
  if (!all && !one) return 'Явных различий нет: группы ошибаются в похожих местах.';
  const parts: string[] = [];
  if (all) {
    parts.push(`${all} ${word(all)} трудно всем — повод объяснить тему иначе`);
  }
  if (one) {
    parts.push(`${one} ${word(one)} трудно только одной группе — повторить с ней`);
  }
  return `${parts.join('; ')}.`;
}

/** Название группы по выдаче */
export function groupTitle(groups: CompareGroup[], homeworkId: string | null): string {
  return groups.find((g) => g.homeworkId === homeworkId)?.courseTitle ?? 'группа';
}
