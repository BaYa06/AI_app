/**
 * Редактор «Верно / неверно» (plan/new/test_builder.md, этап 10, Tests 43): тип упражнения,
 * новое утверждение, правка текста и ответа, вариант «нет в тексте».
 */
import { describe, expect, it } from '@jest/globals';
import { parseMarkup, validate, type Content, type Exercise, type Item } from '../model';
import {
  exerciseType,
  newTfItem,
  setExerciseType,
  setTfNotGiven,
  tfGap,
  tfText,
  typeBlocked,
  updateTfItem,
} from '../editorLogic';

const doc = (text: string, lang: 'de' | 'en' = 'de'): Content => ({
  v: 1,
  lang,
  variants: [{ id: 'A', exercises: parseMarkup(text, { lang }).exercises }],
});
const ex0 = (c: Content): Exercise => c.variants[0].exercises[0];
const item = (c: Content, i = 0) => ex0(c).items[i] as Item;
const TF = '# Text\nAnna wohnt in Berlin. = R\nSie hat einen Hund. = F';

describe('тип «Верно / неверно»', () => {
  it('распознаётся и ставится в пустом упражнении', () => {
    const c = doc(TF);
    expect(exerciseType(ex0(c))).toBe('tf');
    const empty: Content = {
      v: 1,
      lang: 'en',
      variants: [{ id: 'A', exercises: [{ id: 'e1', title: 'T', items: [] }] }],
    };
    const next = setExerciseType(empty, 'A', 'e1', 'tf');
    expect(ex0(next)).toMatchObject({ mode: 'tf', defaultKind: 'choice' });
    // Обратно — без notGiven и режима
    const back = setExerciseType({ ...next }, 'A', 'e1', 'write');
    expect(ex0(back).mode).toBeUndefined();
  });

  it('с утверждениями в пропуски не превращается и наоборот', () => {
    expect(typeBlocked(ex0(doc(TF)), 'choice')).toMatch(/удали утверждения/);
    expect(typeBlocked(ex0(doc('# P\nDu [hast] gelernt.')), 'tf')).toMatch(/отдельным/);
  });
});

describe('утверждения', () => {
  it('новое утверждение — подписи языка, без перемешивания, документ без ошибок', () => {
    const c = doc(TF, 'de');
    const it1 = newTfItem(c, '  Er spielt Fußball. ', 1, 'de');
    expect(tfText(it1)).toBe('Er spielt Fußball.');
    expect(tfGap(it1)).toMatchObject({
      options: ['Richtig', 'Falsch'],
      correct: 1,
      shuffle: false,
    });
    const ids = [item(c).id, item(c, 1).id];
    expect(ids).not.toContain(it1.id);
    const next: Content = {
      ...c,
      variants: [{ id: 'A', exercises: [{ ...ex0(c), items: [...ex0(c).items, it1] }] }],
    };
    expect(validate(next)).toEqual([]);
  });

  it('правка текста и ответа не меняет id ответа', () => {
    const c = doc(TF);
    const gapId = tfGap(item(c))!.gap;
    const a = updateTfItem(c, 'A', ex0(c).id, item(c).id, { correct: 1 });
    expect(tfGap(item(a))).toMatchObject({ gap: gapId, correct: 1 });
    const b = updateTfItem(a, 'A', ex0(a).id, item(a).id, { text: 'Anna wohnt in Köln.' });
    expect(tfText(item(b))).toBe('Anna wohnt in Köln.');
    expect(tfGap(item(b))).toMatchObject({ gap: gapId, correct: 1 });
    expect(validate(b)).toEqual([]);
  });
});

describe('вариант «нет в тексте»', () => {
  it('включить — третья подпись у всех; выключить нельзя, пока он где-то верный', () => {
    const c = doc(TF, 'en');
    const on = setTfNotGiven(c, 'A', ex0(c).id, true);
    if (!('content' in on)) throw new Error('ожидали content');
    expect(ex0(on.content).notGiven).toBe(true);
    expect(tfGap(item(on.content, 1))!.options).toEqual(['True', 'False', 'Not given']);
    expect(validate(on.content)).toEqual([]);

    const picked = updateTfItem(on.content, 'A', ex0(c).id, item(c, 1).id, { correct: 2 });
    const off = setTfNotGiven(picked, 'A', ex0(c).id, false);
    expect(off).toEqual({ error: 'Сначала поменяй ответ «нет в тексте» у утверждений: 2.' });

    const ok = setTfNotGiven(on.content, 'A', ex0(c).id, false);
    if (!('content' in ok)) throw new Error('ожидали content');
    expect(ex0(ok.content).notGiven).toBeUndefined();
    expect(tfGap(item(ok.content))!.options).toEqual(['True', 'False']);
    expect(validate(ok.content)).toEqual([]);
  });
});
