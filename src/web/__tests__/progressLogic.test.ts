import { describe, expect, it } from '@jest/globals';
import { buildMatrix, cellLabel, cellOf, setColumnTitle, sortRows } from '../courses/progressLogic';

const set = (setId: string, totalCards: number, unitNumber: number | null = null) => ({
  setId,
  title: setId,
  totalCards,
  isOfficial: unitNumber !== null,
  bookTitle: null,
  unitNumber,
  unitOpen: null,
});

describe('progressLogic', () => {
  it('статус ячейки — как setStudentStatus на сервере', () => {
    expect(cellOf(10, 10)).toEqual({ status: 'completed', pct: 100, seen: 10 });
    expect(cellOf(12, 10).status).toBe('completed');
    expect(cellOf(3, 10)).toEqual({ status: 'started', pct: 30, seen: 3 });
    expect(cellOf(0, 10).status).toBe('not_opened');
    expect(cellOf(0, 0).status).toBe('not_opened');
  });

  it('строки и итоги по наборам', () => {
    const { rows, summary } = buildMatrix({
      sets: [set('a', 10), set('b', 4)],
      students: [
        { id: 'u1', name: 'Яна', avatarKey: null },
        { id: 'u2', name: 'Аня', avatarKey: null },
      ],
      cells: [
        { studentId: 'u1', setId: 'a', seen: 10 },
        { studentId: 'u1', setId: 'b', seen: 2 },
      ],
    });
    expect(rows[0]).toMatchObject({ completed: 1, avgPct: 75 });
    expect(rows[1].cells.map((c) => c.status)).toEqual(['not_opened', 'not_opened']);
    expect(summary).toEqual([
      { completed: 1, started: 0, notOpened: 1 },
      { completed: 0, started: 1, notOpened: 1 },
    ]);
    expect(sortRows(rows, 'name').map((r) => r.student.name)).toEqual(['Аня', 'Яна']);
    expect(sortRows(rows, 'behind')[0].student.name).toBe('Аня');
  });

  it('подписи', () => {
    expect(setColumnTitle(set('x', 1, 3))).toBe('Модуль 3');
    expect(setColumnTitle(set('Свой', 1))).toBe('Свой');
    expect(cellLabel('Аня', 'Модуль 1', cellOf(3, 10), 10)).toBe('Аня, Модуль 1: 3 из 10 слов');
  });
});
