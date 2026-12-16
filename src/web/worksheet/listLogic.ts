/**
 * Список тестов (plan/new/test_builder.md, Tests 8): статус строки, подписи, фильтры, куда ведёт строка.
 * Чистые функции — проверяются тестами.
 */
import { pluralize } from '@/utils';
import type { WorksheetIssue, WorksheetRow, WorksheetSummary } from '../data/worksheet';
import { shortDate } from '../exam/listLogic';
import { questionsText } from './model';

export type RowStatus = 'draft' | 'live' | 'running' | 'overdue' | 'closed';
export type StatusFilter = 'all' | 'draft' | 'issued';

export const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'Все' },
  { key: 'draft', label: 'Черновики' },
  { key: 'issued', label: 'Выданные' },
];

export function rowStatus(issue: Pick<WorksheetIssue, 'status' | 'mode'> | null): RowStatus {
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
  if (!summary || summary.gaps + (summary.order ?? 0) === 0) {
    return summary?.lang ? `пока пусто · ${LANG_LABEL[summary.lang] ?? ''}` : 'пока пусто';
  }
  const parts = [
    questionsText(summary.gaps, summary.order ?? 0) +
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

export type ListFilter = {
  query: string;
  status: StatusFilter;
  courseId: string | null;
  /** Метка (Tests 25); null — любые */
  tag?: string | null;
};

/** Тест «относится» к курсу: создан в нём или выдан ему */
export function inCourse(r: WorksheetRow, courseId: string): boolean {
  return r.courseId === courseId || (r.groups ?? []).some((g) => g.courseId === courseId);
}

export function filterRows(rows: WorksheetRow[], f: ListFilter): WorksheetRow[] {
  const q = f.query.trim().toLowerCase();
  const tag = f.tag?.toLowerCase() ?? null;
  return rows.filter((r) => {
    if (f.courseId && !inCourse(r, f.courseId)) return false;
    if (tag && !(r.tags ?? []).some((t) => t.toLowerCase() === tag)) return false;
    const draft = rowStatus(r.issue) === 'draft';
    if (f.status === 'draft' && !draft) return false;
    if (f.status === 'issued' && draft) return false;
    if (q) {
      const hay = [r.title, r.courseTitle ?? '', ...(r.tags ?? [])].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/** Все метки тестов по частоте (для фишек-фильтров) */
export function allTags(rows: WorksheetRow[]): string[] {
  const count = new Map<string, { tag: string; n: number }>();
  for (const r of rows) {
    for (const t of r.tags ?? []) {
      const key = t.toLowerCase();
      const cur = count.get(key);
      count.set(key, { tag: cur?.tag ?? t, n: (cur?.n ?? 0) + 1 });
    }
  }
  return [...count.values()]
    .sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag))
    .map((x) => x.tag);
}

/** Курсы списка для фишек: где создан и куда выдан */
export function rowCourses(rows: WorksheetRow[]): { id: string; title: string }[] {
  const seen = new Map<string, string>();
  for (const r of rows) {
    if (r.courseId && r.courseTitle) seen.set(r.courseId, r.courseTitle);
    for (const g of r.groups ?? [])
      if (g.courseId && g.courseTitle) seen.set(g.courseId, g.courseTitle);
  }
  return [...seen].map(([id, title]) => ({ id, title }));
}

/** Коротко о выдаче одной группе: «78 %» / «идёт» / «урок идёт» / «сдали 0» */
export function groupState(g: WorksheetIssue): string {
  if (g.status === 'running') return g.mode === 'live' ? 'урок идёт' : 'идёт';
  if (g.avgScore !== null && g.submitted > 0) return `${g.avgScore} %`;
  return `сдали ${g.submitted} из ${g.assigned}`;
}

/** «Выдан: A2 · 78 %, B1 · идёт» — по последней выдаче в каждой группе; не выдавали — null */
export function groupsText(groups: WorksheetIssue[], max = 3): string | null {
  const shown = groups.filter((g) => g.status !== 'canceled');
  if (shown.length === 0) return null;
  const parts = shown.slice(0, max).map((g) => `${g.courseTitle ?? 'курс'} · ${groupState(g)}`);
  const rest = shown.length - max;
  return `Выдан: ${parts.join(', ')}${rest > 0 ? ` и ещё ${rest}` : ''}`;
}

export const TAG_LIMITS = { count: 8, length: 24 };

/** Метка из поля ввода: как на сервере (cleanTags) — без пустых, длинных и повторов */
export function addTag(tags: string[], raw: string): string[] {
  const tag = raw.replace(/\s+/g, ' ').trim().slice(0, TAG_LIMITS.length);
  if (!tag || tags.length >= TAG_LIMITS.count) return tags;
  if (tags.some((t) => t.toLowerCase() === tag.toLowerCase())) return tags;
  return [...tags, tag];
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
