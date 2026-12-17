/**
 * Редактор сопоставления (plan/new/test_builder.md, этап 12, Tests 54): тип «Сопоставление»,
 * пара, вставка двух колонок, одинаковые ответы.
 */
import { describe, expect, it } from '@jest/globals';
import { parseMarkup, validate, type Content, type Exercise, type Item } from '../model';
import {
  exerciseType,
  newPairItem,
  pairDupNote,
  pairLeft,
  pairRight,
  pairsFromText,
  setExerciseType,
  typeBlocked,
  updatePairItem,
} from '../editorLogic';

const doc = (text: string): Content => ({
  v: 1,
  lang: 'de',
  variants: [{ id: 'A', exercises: parseMarkup(text, { lang: 'de' }).exercises }],
});
const ex0 = (c: Content): Exercise => c.variants[0].exercises[0];
const item = (c: Content, i: number) => ex0(c).items[i] as Item;
const PAIRS = '# T\nder Hund -> собака\ndie Katze -> кошка\nder Vogel -> птица';

describe('тип «Сопоставление»', () => {
  it('распознаётся; «der Hund [собака]» превращается в пары, сломанные строки — нет', () => {
    expect(exerciseType(ex0(doc(PAIRS)))).toBe('match');
    const old = doc('# T\nder Hund [собака]\ndie Katze [кошка]\nder Vogel [птица]');
    expect(typeBlocked(ex0(old), 'match')).toBeNull();
    const m = setExerciseType(old, 'A', ex0(old).id, 'match');
    expect(ex0(m)).toMatchObject({ mode: 'bank', layout: 'match', bank: { distractors: [] } });
    expect(validate(m)).toEqual([]);
    const middle = doc('# T\nDu [bist] hier.');
    expect(typeBlocked(ex0(middle), 'match')).toMatch(/каждая строка — пара/);
  });

  it('из сопоставления в банк — вид снимается, лишние остаются', () => {
    const c = doc(`${PAIRS}\n+ рыба`);
    const bank = setExerciseType(c, 'A', ex0(c).id, 'bank');
    expect(ex0(bank).layout).toBeUndefined();
    expect(ex0(bank).bank).toEqual({ distractors: ['рыба'] });
    expect(exerciseType(ex0(bank))).toBe('bank');
  });
});

describe('пары', () => {
  it('новая и правка: id ответа и другие верные ответы сохраняются', () => {
    const c = doc(PAIRS);
    const p = newPairItem(c, ' das Pferd ', ' лошадь ');
    expect([pairLeft(p), pairRight(p)]).toEqual(['das Pferd', 'лошадь']);
    const gapBefore = item(c, 0).parts[1];
    const withAlt: Content = JSON.parse(JSON.stringify(c));
    (ex0(withAlt).items[0] as Item).parts[1] = {
      ...(gapBefore as object),
      answers: ['собака', 'пёс'],
    } as never;
    const next = updatePairItem(withAlt, 'A', ex0(c).id, item(c, 0).id, 'der Hund', 'псина');
    expect(item(next, 0).parts[1]).toMatchObject({
      gap: (gapBefore as { gap: string }).gap,
      answers: ['псина', 'пёс'],
    });
  });

  it('вставка двух колонок и строк со стрелкой; без пар — ошибка', () => {
    const c = doc(PAIRS);
    const res = pairsFromText('rot\tкрасный\nblau\tсиний\n', c);
    if (!('items' in res)) throw new Error('ожидали пары');
    expect(res.items.map((p) => [pairLeft(p), pairRight(p)])).toEqual([
      ['rot', 'красный'],
      ['blau', 'синий'],
    ]);
    const ids = ex0(c).items.map((x) => x.id);
    expect(ids).not.toContain(res.items[0].id);
    expect(pairsFromText('просто текст\nещё', c)).toEqual({
      error: expect.stringMatching(/Не нашёл пар/),
    });
  });

  it('подсказка про одинаковые ответы', () => {
    expect(pairDupNote(ex0(doc(PAIRS)))).toBeNull();
    expect(pairDupNote(ex0(doc(`${PAIRS}\nder Kater -> Кошка`)))).toMatch(
      /«Кошка» у нескольких пар/
    );
  });
});
