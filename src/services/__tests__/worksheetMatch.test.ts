/** Сопоставление на телефоне (plan/new/test_builder.md, Tests 55) */
import { describe, expect, it } from '@jest/globals';
import { isPhraseBank, listViewGaps, pairGapLabel, type ViewExercise } from '../worksheet';

const pair = (id: string, left: string) => ({
  id,
  parts: [`${left} `, { gap: `g${id}`, kind: 'write' as const }],
});
const WORDS: ViewExercise = {
  id: 'e1',
  title: 'Tiere',
  instruction: '',
  mode: 'bank',
  layout: 'match',
  bank: [
    { id: 't1', text: 'собака' },
    { id: 't2', text: 'кошка' },
    { id: 't3', text: 'кошка' },
  ],
  items: [pair('1', 'der Hund'), pair('2', 'die Katze'), pair('3', 'der Kater')],
};

describe('сопоставление', () => {
  it('слова — не банк фраз (две колонки); длинные ответы — банк фраз (строка + место)', () => {
    expect(isPhraseBank(WORDS)).toBe(false);
    expect(isPhraseBank({ ...WORDS, bank: [{ id: 't', text: 'bleibe ich zu Hause.' }] })).toBe(
      true
    );
  });

  it('пары — пропуски банка с номерами по порядку', () => {
    expect(listViewGaps({ id: 'A', exercises: [WORDS] }).map((g) => [g.number, g.bank])).toEqual([
      [1, true],
      [2, true],
      [3, true],
    ]);
  });

  it('VoiceOver: «Пара 2: die Katze — пусто»', () => {
    expect(pairGapLabel(2, 'die Katze', undefined)).toBe('Пара 2: die Katze — пусто');
    expect(pairGapLabel(2, 'die Katze', 'кошка')).toBe(
      'Пара 2: die Katze — кошка. Нажми, чтобы вернуть'
    );
  });
});
