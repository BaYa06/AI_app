/**
 * Прогресс курса таблицей (plan/new/web_redesign.md, WebUI 10) — чистая логика: ответ
 * course-progress-matrix → строки учеников, итоги по наборам, порядок «сначала отстающие».
 * Статус ячейки — тем же правилом, что setStudentStatus на сервере (карточка ученика совпадает).
 */
import { pluralize } from '@/utils';

export type MatrixSet = {
  setId: string;
  title: string;
  totalCards: number;
  isOfficial: boolean;
  bookTitle: string | null;
  unitNumber: number | null;
  unitOpen: boolean | null;
};
export type MatrixStudent = { id: string; name: string; avatarKey: string | null };
export type MatrixCellRow = { studentId: string; setId: string; seen: number };
export type ProgressMatrix = {
  sets: MatrixSet[];
  students: MatrixStudent[];
  cells: MatrixCellRow[];
};

export type CellStatus = 'completed' | 'started' | 'not_opened';
export type Cell = { status: CellStatus; pct: number; seen: number };

export function cellOf(seen: number, total: number): Cell {
  const pct = total > 0 ? Math.min(100, Math.round((seen / total) * 100)) : 0;
  if (total > 0 && seen >= total) return { status: 'completed', pct: 100, seen };
  return { status: seen > 0 ? 'started' : 'not_opened', pct, seen };
}

export type StudentRow = {
  student: MatrixStudent;
  cells: Cell[];
  /** Сколько наборов пройдено полностью */
  completed: number;
  /** Средний % по всем наборам — для порядка «сначала отстающие» */
  avgPct: number;
};

export type SetSummary = { completed: number; started: number; notOpened: number };

export function buildMatrix(m: ProgressMatrix): { rows: StudentRow[]; summary: SetSummary[] } {
  const seen = new Map<string, number>();
  for (const c of m.cells) seen.set(`${c.studentId}|${c.setId}`, c.seen);
  const rows = m.students.map((student) => {
    const cells = m.sets.map((s) =>
      cellOf(seen.get(`${student.id}|${s.setId}`) ?? 0, s.totalCards)
    );
    const completed = cells.filter((c) => c.status === 'completed').length;
    const avgPct = cells.length
      ? Math.round(cells.reduce((n, c) => n + c.pct, 0) / cells.length)
      : 0;
    return { student, cells, completed, avgPct };
  });
  const summary = m.sets.map((_, i) => ({
    completed: rows.filter((r) => r.cells[i].status === 'completed').length,
    started: rows.filter((r) => r.cells[i].status === 'started').length,
    notOpened: rows.filter((r) => r.cells[i].status === 'not_opened').length,
  }));
  return { rows, summary };
}

export type SortKey = 'name' | 'behind';

export function sortRows(rows: StudentRow[], key: SortKey): StudentRow[] {
  const byName = (a: StudentRow, b: StudentRow) =>
    a.student.name.localeCompare(b.student.name, 'ru');
  return [...rows].sort(key === 'behind' ? (a, b) => a.avgPct - b.avgPct || byName(a, b) : byName);
}

/** Заголовок столбца: у юнита учебника «Модуль 3», полное название — в подсказке */
export function setColumnTitle(s: MatrixSet): string {
  return s.isOfficial && s.unitNumber != null ? `Модуль ${s.unitNumber}` : s.title;
}

/** Подпись ячейки для экранного диктора */
export function cellLabel(student: string, set: string, cell: Cell, total: number): string {
  if (cell.status === 'completed') return `${student}, ${set}: прошёл все слова`;
  if (cell.status === 'not_opened') return `${student}, ${set}: не открывал`;
  return `${student}, ${set}: ${cell.seen} из ${total} ${pluralize(total, 'слова', 'слов', 'слов')}`;
}
