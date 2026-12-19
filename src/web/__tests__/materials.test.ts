import { describe, expect, it } from '@jest/globals';
import {
  openUnitsLabel,
  ownSetsOfCourse,
  startedPct,
  studyLine,
  wordsLabel,
} from '../courses/materialsLogic';

const stat = (started: number, completed: number) => ({
  setId: 's',
  totalCards: 20,
  studentsStarted: started,
  studentsCompleted: completed,
  progressPct: 0,
});

describe('материалы курса: подписи', () => {
  it('кто учит набор', () => {
    expect(studyLine(stat(38, 31), 40)).toBe('учат 38 из 40 · прошли 31');
    expect(studyLine(stat(5, 0), 40)).toBe('учат 5 из 40');
    expect(studyLine(stat(0, 0), 40)).toBe('пока никто не начал');
    expect(studyLine(undefined, 40)).toBe('пока никто не начал');
    expect(studyLine(stat(3, 1), 0)).toBeNull();
    expect(studyLine(stat(3, 1), null)).toBeNull();
    // ушедшие ученики остаются в статистике — больше, чем в курсе, не показываем
    expect(studyLine(stat(45, 2), 40)).toBe('учат 40 из 40 · прошли 2');
  });

  it('доля начавших', () => {
    expect(startedPct(stat(20, 0), 40)).toBe(50);
    expect(startedPct(stat(50, 0), 40)).toBe(100);
    expect(startedPct(undefined, 40)).toBe(0);
    expect(startedPct(stat(3, 0), 0)).toBe(0);
  });

  it('слова и модули', () => {
    expect(wordsLabel(1)).toBe('1 слово');
    expect(wordsLabel(24)).toBe('24 слова');
    expect(wordsLabel(25)).toBe('25 слов');
    expect(openUnitsLabel(5, 8)).toBe('открыто 5 из 8');
  });
});

describe('свои наборы курса', () => {
  const row = (id: string, course: string | null, at: string, hidden = false) => ({
    id,
    course_id: course,
    title: id === 'x' ? null : `Набор ${id}`,
    total_cards: '12',
    is_hidden_from_students: hidden,
    created_at: at,
  });

  it('только этого курса, скрытые тоже, новые сверху', () => {
    const sets = ownSetsOfCourse(
      [
        row('a', 'c1', '2026-12-01T10:00:00Z'),
        row('b', 'c2', '2026-12-10T10:00:00Z'),
        row('c', 'c1', '2026-12-15T10:00:00Z', true),
        row('d', null, '2026-12-16T10:00:00Z'),
        row('x', 'c1', '2026-11-01T10:00:00Z'),
      ],
      'c1'
    );
    expect(sets.map((s) => s.id)).toEqual(['c', 'a', 'x']);
    expect(sets[0].hidden).toBe(true);
    expect(sets[0].totalCards).toBe(12);
    expect(sets[2].title).toBe('Без названия');
  });
});
