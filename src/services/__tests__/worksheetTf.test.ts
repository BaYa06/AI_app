/** «Верно / неверно» на телефоне (plan/new/test_builder.md, Tests 44) */
import { describe, expect, it } from '@jest/globals';
import {
  listViewGaps,
  nextEmptyGap,
  tfGapOf,
  tfTextOf,
  unitCount,
  type ViewItem,
  type WorksheetView,
} from '../worksheet';

const tf = (id: string, text: string): ViewItem => ({
  id,
  parts: [
    `${text} `,
    {
      gap: `g${id}`,
      kind: 'choice',
      options: [
        { i: 0, text: 'True' },
        { i: 1, text: 'False' },
      ],
    },
  ],
});
const VIEW: WorksheetView = {
  id: 'A',
  exercises: [
    {
      id: 'e1',
      title: 'Gaps',
      instruction: '',
      items: [{ id: 'w', parts: ['I ', { gap: 'gw', kind: 'write' }] }],
    },
    {
      id: 'e2',
      title: 'TF',
      instruction: '',
      mode: 'tf',
      items: [tf('1', 'Anna is 12.'), tf('2', 'She has a dog.')],
    },
  ],
};

describe('утверждения', () => {
  it('текст и выбор утверждения', () => {
    const item = VIEW.exercises[1].items[0] as ViewItem;
    expect(tfTextOf(item)).toBe('Anna is 12.');
    expect(tfGapOf(item)?.gap).toBe('g1');
    expect(tfGapOf({ id: 'x', parts: ['nothing'] })).toBeNull();
  });

  it('нумерация сквозная, флаг tf только у утверждений', () => {
    expect(unitCount(VIEW)).toBe(3);
    expect(listViewGaps(VIEW).map((g) => [g.number, !!g.tf])).toEqual([
      [1, false],
      [2, true],
      [3, true],
    ]);
  });

  it('«Далее» после поля ведёт к пустому утверждению, отвеченное пропускает', () => {
    expect(nextEmptyGap(VIEW, { gw: 'am' }, 'gw')).toMatchObject({ number: 2, tf: true });
    expect(nextEmptyGap(VIEW, { gw: 'am', g1: 0 }, 'gw')).toMatchObject({ number: 3 });
  });
});
