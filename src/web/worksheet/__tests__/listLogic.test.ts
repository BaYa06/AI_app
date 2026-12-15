import { describe, expect, it } from '@jest/globals';
import type { WorksheetIssue, WorksheetRow } from '../../data/worksheet';
import {
  addTag,
  allTags,
  filterRows,
  groupsText,
  issueText,
  rowStatus,
  rowTarget,
  summaryText,
} from '../listLogic';

const issue = (over: Partial<WorksheetIssue> = {}): WorksheetIssue => ({
  homeworkId: 'h1',
  courseId: 'c1',
  courseTitle: 'Немецкий A2',
  mode: 'homework',
  status: 'running',
  dueAt: '2026-12-18T17:00:00.000Z',
  issuedAt: '2026-12-15T10:00:00.000Z',
  assigned: 24,
  submitted: 18,
  avgScore: 76,
  ...over,
});

const row = (over: Partial<WorksheetRow> = {}): WorksheetRow => ({
  id: 'w1',
  title: 'Perfekt mit haben',
  courseId: 'c1',
  courseTitle: 'Немецкий A2',
  tags: [],
  groups: [],
  summary: { lang: 'de', variants: 2, exercises: 2, items: 32, gaps: 64, write: 52, choice: 12 },
  source: 'manual',
  createdAt: '2026-12-15T10:00:00.000Z',
  updatedAt: '2026-12-15T10:00:00.000Z',
  issue: null,
  ...over,
});

describe('worksheet list logic (Tests 8)', () => {
  it('статус строки', () => {
    expect(rowStatus(null)).toBe('draft');
    expect(rowStatus(issue())).toBe('running');
    expect(rowStatus(issue({ mode: 'live' }))).toBe('live');
    expect(rowStatus(issue({ status: 'overdue' }))).toBe('overdue');
    expect(rowStatus(issue({ status: 'closed', mode: 'live' }))).toBe('closed');
    expect(rowStatus(issue({ status: 'canceled' }))).toBe('draft');
  });

  it('сводка теста', () => {
    expect(summaryText(row().summary)).toBe('64 пропуска, 12 с выбором · 2 варианта · немецкий');
    expect(
      summaryText({ lang: 'en', variants: 1, exercises: 1, items: 5, gaps: 5, write: 0, choice: 5 })
    ).toBe('5 пропусков, все с выбором · английский');
    expect(summaryText(null)).toBe('пока пусто');
  });

  it('итог выдачи', () => {
    expect(issueText(null)).toBeNull();
    expect(issueText(issue({ status: 'closed' }))).toBe(
      'выдан 15 декабря · сдали 18 из 24 · средний балл 76'
    );
    expect(issueText(issue({ submitted: 0, avgScore: null }))).toBe(
      'срок 18 декабря · сдали 0 из 24'
    );
  });

  it('фильтры', () => {
    const rows = [
      row(),
      row({
        id: 'w2',
        title: 'Past Simple',
        courseId: 'c2',
        courseTitle: 'English',
        issue: issue(),
      }),
    ];
    expect(
      filterRows(rows, { query: '', status: 'draft', courseId: null }).map((r) => r.id)
    ).toEqual(['w1']);
    expect(
      filterRows(rows, { query: '', status: 'issued', courseId: null }).map((r) => r.id)
    ).toEqual(['w2']);
    expect(filterRows(rows, { query: 'past', status: 'all', courseId: null })).toHaveLength(1);
    expect(filterRows(rows, { query: 'english', status: 'all', courseId: null })).toHaveLength(1);
    expect(filterRows(rows, { query: '', status: 'all', courseId: 'c1' })).toHaveLength(1);
  });

  it('куда ведёт строка', () => {
    expect(rowTarget(row())).toBe('/worksheets/w1');
    expect(rowTarget(row({ issue: issue({ mode: 'live' }) }))).toBe('/worksheets/w1/live/h1');
    expect(rowTarget(row({ issue: issue({ status: 'overdue' }) }))).toBe(
      '/worksheets/w1/results/h1'
    );
  });
});

describe('«Мои тесты» (Tests 25)', () => {
  it('курс: создан в нём или выдан ему; тест без курса', () => {
    const rows = [
      row({ id: 'a', courseId: null, courseTitle: null }),
      row({ id: 'b', courseId: null, courseTitle: null, groups: [issue({ courseId: 'c2' })] }),
      row({ id: 'c', courseId: 'c2' }),
    ];
    const f = { query: '', status: 'all' as const };
    expect(filterRows(rows, { ...f, courseId: 'c2' }).map((r) => r.id)).toEqual(['b', 'c']);
    expect(filterRows(rows, { ...f, courseId: null }).map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });

  it('метки: фильтр без учёта регистра, поиск по меткам, частые первыми', () => {
    const rows = [
      row({ id: 'a', title: 'Тест 1', tags: ['A2', 'Perfekt'] }),
      row({ id: 'b', title: 'Тест 2', tags: ['a2'] }),
      row({ id: 'c', title: 'Тест 3', tags: ['B1'] }),
    ];
    const f = { query: '', status: 'all' as const, courseId: null };
    expect(filterRows(rows, { ...f, tag: 'a2' }).map((r) => r.id)).toEqual(['a', 'b']);
    expect(filterRows(rows, { ...f, query: 'perf' }).map((r) => r.id)).toEqual(['a']);
    expect(allTags(rows)).toEqual(['A2', 'B1', 'Perfekt']);
  });

  it('строка групп', () => {
    expect(groupsText([])).toBeNull();
    expect(
      groupsText([
        issue({ courseTitle: 'A2', status: 'closed', avgScore: 78 }),
        issue({ courseTitle: 'B1', status: 'running' }),
        issue({ courseTitle: 'C1', status: 'running', mode: 'live' }),
        issue({ courseTitle: 'D', status: 'overdue', submitted: 0, avgScore: null }),
      ])
    ).toBe('Выдан: A2 · 78 %, B1 · идёт, C1 · урок идёт и ещё 1');
  });

  it('добавить метку: пустые, повторы и сверх 8 — нет', () => {
    expect(addTag(['A2'], '  a2 ')).toEqual(['A2']);
    expect(addTag(['A2'], '   ')).toEqual(['A2']);
    expect(addTag([], ' Perfekt  mit ')).toEqual(['Perfekt mit']);
    expect(addTag(['1', '2', '3', '4', '5', '6', '7', '8'], 'x')).toHaveLength(8);
  });
});
