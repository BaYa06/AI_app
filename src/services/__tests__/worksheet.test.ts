import { describe, expect, it } from '@jest/globals';
import {
  compactAnswers,
  filledCount,
  insertAt,
  listViewGaps,
  mergeAnswers,
  nextEmptyGap,
  secondsLeft,
  type WorksheetView,
} from '../worksheet';

const view: WorksheetView = {
  id: 'A',
  exercises: [
    {
      id: 'e1',
      title: 'Perfekt',
      instruction: '',
      items: [
        {
          id: 'i1',
          hint: 'lernen',
          parts: [
            'Du ',
            { gap: 'g1', kind: 'write' },
            ' zwei Jahre ',
            { gap: 'g2', kind: 'write' },
            '.',
          ],
        },
        {
          id: 'i2',
          parts: [
            'Sie ',
            {
              gap: 'g3',
              kind: 'choice',
              options: [
                { i: 1, text: 'gelest' },
                { i: 0, text: 'gelesen' },
              ],
            },
          ],
        },
      ],
    },
    {
      id: 'e2',
      title: '',
      instruction: '',
      items: [{ id: 'i3', parts: [{ gap: 'g4', kind: 'write' }] }],
    },
  ],
};

describe('экран теста: правила', () => {
  it('сквозная нумерация пропусков и подсчёт заполненных', () => {
    expect(listViewGaps(view).map((g) => [g.gap.gap, g.number, g.exercise, g.item])).toEqual([
      ['g1', 1, 0, 0],
      ['g2', 2, 0, 0],
      ['g3', 3, 0, 1],
      ['g4', 4, 1, 0],
    ]);
    expect(filledCount(view, { g1: 'hast', g2: '  ', g3: 0 })).toBe(2);
  });

  it('«Далее» — следующий пустой, по кругу; всё заполнено — null', () => {
    expect(nextEmptyGap(view, { g2: 'x' }, 'g1')?.gap.gap).toBe('g3');
    expect(nextEmptyGap(view, { g1: 'a', g2: 'b', g3: 1 }, 'g4')).toBeNull();
    expect(nextEmptyGap(view, { g2: 'b', g3: 1, g4: 'c' }, 'g4')?.gap.gap).toBe('g1');
    expect(nextEmptyGap(view, {}, null)?.gap.gap).toBe('g1');
  });

  it('ä ö ü ß — на место курсора и вместо выделения', () => {
    expect(insertAt('gehrt', { start: 3, end: 3 }, 'ö')).toEqual({ text: 'gehört', cursor: 4 });
    expect(insertAt('Strase', { start: 4, end: 5 }, 'ß')).toEqual({ text: 'Straße', cursor: 5 });
    expect(insertAt('a', null, 'ü')).toEqual({ text: 'aü', cursor: 2 });
  });

  it('при входе локальные ответы важнее серверных, стёртое — стёрто', () => {
    expect(mergeAnswers({ g1: 'hat', g2: 'x' }, { g1: 'hast', g2: '' })).toEqual({ g1: 'hast' });
    expect(compactAnswers({ g1: 'hast', g2: ' ', g3: 0 })).toEqual({ g1: 'hast', g3: 0 });
  });

  it('таймер по серверным часам', () => {
    const now = Date.parse('2026-12-15T10:00:00Z');
    expect(secondsLeft('2026-12-15T10:05:00Z', now, 30_000)).toBe(270);
    expect(secondsLeft('2026-12-15T09:00:00Z', now, 0)).toBe(0);
    expect(secondsLeft(null, now, 0)).toBeNull();
  });
});

describe('окно сдачи', () => {
  it('сколько пустых — с правильным словом', async () => {
    const { submitConfirm } = await import('../worksheet');
    expect(submitConfirm(0).title).toBe('Сдать тест?');
    expect(submitConfirm(1).title).toBe('Осталось 1 пустой пропуск');
    expect(submitConfirm(3).title).toBe('Осталось 3 пустых пропуска');
    expect(submitConfirm(12).title).toBe('Осталось 12 пустых пропусков');
  });
});

describe('разбор', () => {
  it('только ошибки и счёт', async () => {
    const { mistakesOnly, reviewCounts, pointsText } = await import('../worksheet');
    const g = (gap: string, verdict: 'correct' | 'half' | 'wrong' | 'none') => ({
      gap,
      number: 1,
      given: 'x',
      answer: 'y',
      verdict,
      points: 0,
    });
    const exercises = [
      {
        id: 'e1',
        title: '',
        instruction: '',
        items: [
          { id: 'i1', parts: ['a ', g('g1', 'correct')] },
          { id: 'i2', parts: [g('g2', 'wrong'), g('g3', 'half')] },
        ],
      },
      { id: 'e2', title: '', instruction: '', items: [{ id: 'i3', parts: [g('g4', 'correct')] }] },
    ];
    expect(mistakesOnly(exercises).map((e) => e.items.map((i) => i.id))).toEqual([['i2']]);
    expect(reviewCounts(exercises)).toEqual({ correct: 2, half: 1, wrong: 1, none: 0 });
    expect(pointsText(2.5, 4)).toBe('2,5 из 4');
  });
});
