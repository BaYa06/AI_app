import { describe, expect, it } from '@jest/globals';
import type { WorksheetIssue, WorksheetRow } from '../../data/worksheet';
import { filterRows, issueText, rowStatus, rowTarget, summaryText } from '../listLogic';

const issue = (over: Partial<WorksheetIssue> = {}): WorksheetIssue => ({
  homeworkId: 'h1',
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
