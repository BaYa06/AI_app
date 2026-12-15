/**
 * Список тестов (plan/new/test_builder.md, Tests 8): статус строки, подписи, фильтры, куда ведёт строка.
 * Чистые функции — проверяются тестами.
 */
import { pluralize } from '@/utils';
import type { WorksheetIssue, WorksheetRow, WorksheetSummary } from '../data/worksheet';
import { shortDate } from '../exam/listLogic';

export type RowStatus = 'draft' | 'live' | 'running' | 'overdue' | 'closed';
export type StatusFilter = 'all' | 'draft' | 'issued';

export const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'Все' },
  { key: 'draft', label: 'Черновики' },
  { key: 'issued', label: 'Выданные' },
];

export function rowStatus(issue: WorksheetIssue | null): RowStatus {
  if (!issue || issue.status === 'canceled') return 'draft';
  if (issue.status === 'running') return issue.mode === 'live' ? 'live' : 'running';
  return issue.status;
}

export function statusBadge(status: RowStatus): {
  label: string;
  tone: 'neutral' | 'primary' | 'warning' | 'success';
} {
  switch (status) {
    case 'draft':
      return { label: 'Черновик', tone: 'neutral' };
    case 'live':
      return { label: 'Идёт урок', tone: 'primary' };
    case 'running':
      return { label: 'Выдан', tone: 'primary' };
    case 'overdue':
      return { label: 'Срок прошёл', tone: 'warning' };
    default:
      return { label: 'Закрыт', tone: 'success' };
  }
}

export const LANG_LABEL: Record<string, string> = { en: 'английский', de: 'немецкий' };

/** «64 пропуска, 12 с выбором · варианты A и B · немецкий» */
export function summaryText(summary: WorksheetSummary | null): string {
  if (!summary || summary.gaps === 0) {
    return summary?.lang ? `пока пусто · ${LANG_LABEL[summary.lang] ?? ''}` : 'пока пусто';
  }
  const parts = [
    `${summary.gaps} ${pluralize(summary.gaps, 'пропуск', 'пропуска', 'пропусков')}` +
      (summary.choice > 0 && summary.write > 0 ? `, ${summary.choice} с выбором` : '') +
      (summary.choice > 0 && summary.write === 0 ? ', все с выбором' : ''),
    summary.variants > 1
      ? `${summary.variants} ${pluralize(summary.variants, 'вариант', 'варианта', 'вариантов')}`
      : null,
    summary.lang ? LANG_LABEL[summary.lang] : null,
  ];
  return parts.filter(Boolean).join(' · ');
}

/** «сдали 18 из 24 · средний балл 76» / «урок до 14:35» / «срок 18 декабря» */
export function issueText(issue: WorksheetIssue | null): string | null {
  if (!issue || issue.status === 'canceled') return null;
  const parts: string[] = [];
  if (issue.status === 'running') {
    if (issue.mode === 'live') {
      const d = new Date(issue.dueAt);
      parts.push(`урок до ${pad(d.getHours())}:${pad(d.getMinutes())}`);
    } else {
      parts.push(`срок ${shortDate(issue.dueAt)}`);
    }
  } else {
    parts.push(`выдан ${shortDate(issue.issuedAt)}`);
  }
  parts.push(`сдали ${issue.submitted} из ${issue.assigned}`);
  if (issue.avgScore !== null && issue.submitted > 0) parts.push(`средний балл ${issue.avgScore}`);
  return parts.join(' · ');
}

const pad = (n: number) => String(n).padStart(2, '0');

export function filterRows(
  rows: WorksheetRow[],
  f: { query: string; status: StatusFilter; courseId: string | null }
): WorksheetRow[] {
  const q = f.query.trim().toLowerCase();
  return rows.filter((r) => {
    if (f.courseId && r.courseId !== f.courseId) return false;
    const draft = rowStatus(r.issue) === 'draft';
    if (f.status === 'draft' && !draft) return false;
    if (f.status === 'issued' && draft) return false;
    if (q && !r.title.toLowerCase().includes(q) && !r.courseTitle.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });
}

/** Куда ведёт строка: урок идёт — монитор, выданный — итоги, черновик — редактор */
export function rowTarget(row: WorksheetRow): string {
  const status = rowStatus(row.issue);
  if (row.issue && status === 'live') return `/worksheets/${row.id}/live/${row.issue.homeworkId}`;
  if (row.issue && status !== 'draft') {
    return `/worksheets/${row.id}/results/${row.issue.homeworkId}`;
  }
  return `/worksheets/${row.id}`;
}
