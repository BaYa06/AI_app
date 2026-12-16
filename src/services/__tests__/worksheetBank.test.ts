/**
 * Банк слов на телефоне (plan/new/test_builder.md, Tests 34; ТЗ, экран 5).
 */
import { describe, expect, it } from '@jest/globals';
import {
  bankGapIds,
  bankGapLabel,
  bankTiles,
  filledCount,
  listViewGaps,
  nextEmptyBankGap,
  nextEmptyGap,
  placeTile,
  type ViewExercise,
  type WorksheetView,
} from '../worksheet';

const bankEx: ViewExercise = {
  id: 'e1',
  title: 'Perfekt',
  instruction: '',
  mode: 'bank',
  hasExtra: true,
  bank: [
    { id: 't1', text: 'haben' },
    { id: 't2', text: 'hast' },
    { id: 't3', text: 'haben' },
    { id: 't4', text: 'habt' },
  ],
  items: [
    { id: 'i1', parts: ['Wir ', { gap: 'g1', kind: 'write' }, ' gelernt.'] },
    {
      id: 'i2',
      parts: [
        'Du ',
        { gap: 'g2', kind: 'write' },
        ' es ',
        {
          gap: 'g3',
          kind: 'choice',
          options: [
            { i: 0, text: 'gesehen' },
            { i: 1, text: 'gesieht' },
          ],
        },
      ],
    },
    { id: 'i3', parts: ['Sie ', { gap: 'g4', kind: 'write' }, ' Zeit.'] },
  ],
};
const view: WorksheetView = {
  id: 'A',
  exercises: [
    bankEx,
    {
      id: 'e2',
      title: '',
      instruction: '',
      items: [{ id: 'i4', parts: [{ gap: 'g5', kind: 'write' }] }],
    },
  ],
};

describe('банк слов: пропуски', () => {
  it('«пишет» в банке — пропуск банка; выбор и обычные упражнения — нет', () => {
    expect(listViewGaps(view).map((g) => [g.gap.gap, g.bank])).toEqual([
      ['g1', true],
      ['g2', true],
      ['g3', false],
      ['g4', true],
      ['g5', false],
    ]);
    expect(bankGapIds(bankEx)).toEqual(['g1', 'g2', 'g4']);
    expect(bankGapIds(view.exercises[1])).toEqual([]);
  });

  it('«Далее» ведёт и в пропуск банка; заполненный банк считается', () => {
    expect(nextEmptyGap(view, { g1: 'haben' }, 'g1')?.gap.gap).toBe('g2');
    expect(filledCount(view, { g1: 'haben', g4: 'habt' })).toBe(2);
  });
});

describe('банк слов: плитки', () => {
  it('одинаковые слова занимают плитки по порядку; чужой ответ плитку не занимает', () => {
    const tiles = bankTiles(bankEx, { g1: 'haben', g2: 'haben', g4: 'gehabt' });
    expect(tiles.map((t) => [t.id, t.usedBy])).toEqual([
      ['t1', 'g1'],
      ['t2', null],
      ['t3', 'g2'],
      ['t4', null],
    ]);
    // Ответы чужих упражнений банк не трогают
    expect(bankTiles(bankEx, { g5: 'hast' }).every((t) => t.usedBy === null)).toBe(true);
  });

  it('плитка — в активный пропуск, дальше активный — следующий пустой', () => {
    expect(placeTile(bankEx, {}, 'g2', 'hast')).toEqual({
      gapId: 'g2',
      answers: { g2: 'hast' },
      next: 'g4',
    });
    // Активного нет — в первый пустой
    expect(placeTile(bankEx, { g1: 'haben' }, null, 'hast')?.gapId).toBe('g2');
    // Активный заполнен — слово заменяется
    expect(placeTile(bankEx, { g1: 'haben' }, 'g1', 'habt')?.answers).toEqual({ g1: 'habt' });
    // Последний пустой заполнен — дальше некуда
    expect(placeTile(bankEx, { g1: 'haben', g2: 'hast' }, 'g4', 'habt')?.next).toBeNull();
    expect(placeTile(bankEx, { g1: 'a', g2: 'b', g4: 'c' }, null, 'habt')).toBeNull();
    // Пропуск не из банка этого упражнения — как без активного
    expect(placeTile(bankEx, {}, 'g5', 'hast')?.gapId).toBe('g1');
  });

  it('следующий пустой — по кругу внутри упражнения', () => {
    expect(nextEmptyBankGap(bankEx, { g1: 'x' }, 'g4')).toBe('g2');
    expect(nextEmptyBankGap(bankEx, { g1: 'x', g2: 'y', g4: 'z' }, 'g1')).toBeNull();
  });

  it('подписи для VoiceOver', () => {
    expect(bankGapLabel(3, undefined)).toBe('Пропуск 3, пустой');
    expect(bankGapLabel(3, 'haben')).toBe('Пропуск 3: haben. Нажми, чтобы вернуть слово');
  });
});
