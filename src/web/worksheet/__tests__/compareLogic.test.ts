import { describe, expect, it } from '@jest/globals';
import { cellText, compareHeadline, errorTone, groupTitle } from '../compareLogic';
import type { CompareGap, CompareGroup } from '../../data/worksheet';

const group = (homeworkId: string, submitted = 5): CompareGroup => ({
  homeworkId,
  courseId: `c${homeworkId}`,
  courseTitle: `Группа ${homeworkId}`,
  mode: 'homework',
  status: 'closed',
  dueAt: '',
  issuedAt: '',
  assigned: 10,
  submitted,
  avgScore: 70,
});
const gap = (kind: CompareGap['kind']): CompareGap => ({
  gapId: 'g',
  variant: 'A',
  number: 1,
  sentence: '',
  answer: '',
  perGroup: {},
  kind,
  hardIn: null,
  maxPct: 0,
});

describe('сравнить группы (Tests 27)', () => {
  it('цвет и ячейка', () => {
    expect([errorTone(60), errorTone(30), errorTone(10)]).toEqual(['error', 'warning', 'success']);
    expect(cellText(undefined)).toBe('—');
    expect(cellText(null)).toBe('мало работ');
    expect(cellText({ errorPct: 42, total: 5, topWrong: null })).toBe('42 %');
  });

  it('вывод сверху', () => {
    const groups = [group('1'), group('2')];
    expect(compareHeadline([], [group('1', 0), group('2', 0)])).toMatch(/когда группы сдадут/);
    expect(compareHeadline([gap(null)], groups)).toMatch(/Явных различий нет/);
    expect(compareHeadline([gap('everywhere'), gap('everywhere'), gap('one')], groups)).toBe(
      '2 пропуска трудно всем — повод объяснить тему иначе; 1 пропуск трудно только одной группе — повторить с ней.'
    );
    expect(groupTitle(groups, '2')).toBe('Группа 2');
    // Есть сборка — «вопросы» (Tests 33)
    expect(compareHeadline([gap('everywhere'), { ...gap('one'), unit: 'order' }], groups)).toBe(
      '1 вопрос трудно всем — повод объяснить тему иначе; 1 вопрос трудно только одной группе — повторить с ней.'
    );
  });
});
