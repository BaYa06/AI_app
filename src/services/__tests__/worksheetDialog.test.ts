/** Диалог на телефоне (plan/new/test_builder.md, Tests 49) */
import { describe, expect, it } from '@jest/globals';
import {
  bankGapLabel,
  isPhraseBank,
  lineNumbers,
  listViewGaps,
  type ViewExercise,
} from '../worksheet';

const EX: ViewExercise = {
  id: 'e1',
  title: 'Im Restaurant',
  instruction: '',
  layout: 'dialog',
  mode: 'bank',
  bank: [
    { id: 't1', text: 'Ein Glas Wasser, bitte.' },
    { id: 't2', text: 'die Suppe' },
  ],
  items: [
    { id: 'i1', speaker: 'Kellner', context: true, parts: ['Guten Abend!'] },
    { id: 'i2', speaker: 'Gast', parts: [{ gap: 'g1', kind: 'write' }] },
    { id: 'i3', parts: ['(später)'], context: true },
    { id: 'i4', speaker: 'Gast', parts: ['Ich nehme ', { gap: 'g2', kind: 'write' }] },
  ],
};

describe('диалог', () => {
  it('номера только у строк с вопросом; пропуски — сквозные', () => {
    expect(lineNumbers(EX.items)).toEqual([null, 1, null, 2]);
    expect(listViewGaps({ id: 'A', exercises: [EX] }).map((g) => g.number)).toEqual([1, 2]);
  });

  it('банк фраз — если есть плитка длиннее 2 слов', () => {
    expect(isPhraseBank(EX)).toBe(true);
    expect(isPhraseBank({ ...EX, bank: [{ id: 't', text: 'die Suppe' }] })).toBe(false);
    expect(isPhraseBank({ ...EX, mode: undefined })).toBe(false);
  });

  it('VoiceOver: имя говорящего перед пропуском', () => {
    expect(bankGapLabel(2, undefined, 'Gast')).toBe('Gast: пропуск 2, пустой');
    expect(bankGapLabel(2, 'die Suppe')).toBe('Пропуск 2: die Suppe. Нажми, чтобы вернуть слово');
  });
});
