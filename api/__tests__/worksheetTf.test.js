/**
 * «True / False» (plan/new/test_builder.md, этап 10, Tests 42): разметка «= T / F / ?», проверка
 * документа, вид у ученика, баллы — как у выбора, совместимость со старым приложением.
 */
import { describe, expect, it } from '@jest/globals';

import { scoreAnswers } from '../_worksheet/check.js';
import { attemptReview, gapStats, studentReview } from '../_worksheet/results.js';
import {
  copyVariant,
  listUnits,
  needsNewApp,
  parseMarkup,
  stats,
  studentView,
  tfOptions,
  toMarkup,
  validate,
} from '../_worksheet/model.js';

const TEXT = `# Annas Wochenende
> Richtig oder falsch?
1. Anna wohnt in Berlin. = R
2. Sie arbeitet am Samstag. = F
3. 2 + 2 = 4 = T`;

const doc = (exercises, lang = 'de') => ({ v: 1, lang, variants: [{ id: 'A', exercises }] });
const codes = (content) => validate(content).map((e) => e.code);
const gapOf = (item) => item.parts.find((p) => typeof p === 'object');

describe('разметка «= T / F / ?»', () => {
  it('строки утверждений → упражнение tf с подписями языка теста', () => {
    const { exercises, errors } = parseMarkup(TEXT, { lang: 'de' });
    expect(errors).toEqual([]);
    expect(exercises).toHaveLength(1);
    const ex = exercises[0];
    expect(ex.mode).toBe('tf');
    expect(ex.notGiven).toBeUndefined();
    expect(ex.items.map((it) => gapOf(it).correct)).toEqual([0, 1, 0]);
    expect(gapOf(ex.items[0])).toMatchObject({
      kind: 'choice',
      options: ['Richtig', 'Falsch'],
      shuffle: false,
    });
    // Делим по последнему «=»
    expect(ex.items[2].parts[0]).toBe('2 + 2 = 4 ');
    expect(codes(doc(exercises))).toEqual([]);
  });

  it('английский по умолчанию; «?» включает третий вариант у всего упражнения', () => {
    const { exercises } = parseMarkup('Tom is ten. = T\nHe likes cats. = ?\nHe has a dog. = f');
    const ex = exercises[0];
    expect(ex.notGiven).toBe(true);
    expect(ex.items.map((it) => gapOf(it).options)).toEqual([
      ['True', 'False', 'Not given'],
      ['True', 'False', 'Not given'],
      ['True', 'False', 'Not given'],
    ]);
    expect(ex.items.map((it) => gapOf(it).correct)).toEqual([0, 2, 1]);
    expect(codes(doc(exercises, 'en'))).toEqual([]);
  });

  it('не путается со сборкой, пропусками и стрелкой', () => {
    const { exercises } = parseMarkup(
      'Вчера я позвонил. = Ich habe angerufen.\n= Heute kann ich nicht.\nDu [hast] T = F'
    );
    // «Собери» и строка с пропуском — не утверждения (последняя — ошибка «mixed», а не tf)
    expect(exercises[0].mode).toBe('order');
    expect(parseMarkup('gehen -> ging = T').exercises[0]?.mode).not.toBe('tf');
    expect(parseMarkup('Ich bin hier. = TT').exercises[0]?.mode).not.toBe('tf');
  });

  it('утверждения и другие строки в одном упражнении — ошибка mixed_tf', () => {
    const a = parseMarkup('Anna wohnt in Berlin. = R\nDu [hast] gelernt.');
    expect(a.errors.map((e) => e.code)).toEqual(['mixed_tf']);
    const b = parseMarkup('Du [hast] gelernt.\nAnna wohnt in Berlin. = R');
    expect(b.errors.map((e) => e.code)).toEqual(['mixed_tf']);
    const c = parseMarkup('Du [hast] gelernt.\n# Teil 2\nAnna wohnt in Berlin. = R');
    expect(c.errors).toEqual([]);
    expect(c.exercises.map((e) => e.mode)).toEqual([undefined, 'tf']);
  });

  it('toMarkup и обратно — то же самое', () => {
    const { exercises } = parseMarkup(TEXT, { lang: 'de' });
    const again = parseMarkup(toMarkup(exercises), { lang: 'de' }).exercises;
    expect(again[0].items.map((it) => gapOf(it).correct)).toEqual([0, 1, 0]);
    expect(toMarkup(exercises)).toContain('Anna wohnt in Berlin. = R');
    const en = parseMarkup('Tom is ten. = T\nHe likes cats. = ?').exercises;
    expect(toMarkup(en)).toContain('He likes cats. = ?');
  });
});

describe('validate «True / False»', () => {
  const tfEx = (parts, extra = {}) => ({
    id: 'e1',
    title: 'TF',
    mode: 'tf',
    items: [{ id: 'i1', parts }],
    ...extra,
  });
  const gap = (extra = {}) => ({
    gap: 'g1',
    kind: 'choice',
    options: ['True', 'False'],
    correct: 1,
    shuffle: false,
    ...extra,
  });

  it('правильное утверждение — без ошибок', () => {
    expect(codes(doc([tfEx(['Tom is ten. ', gap()])], 'en'))).toEqual([]);
  });

  it('подписи не того языка, перемешивание, пропуск не в конце, два пропуска', () => {
    expect(codes(doc([tfEx(['Tom is ten. ', gap()])], 'de'))).toEqual(['tf_options']);
    expect(codes(doc([tfEx(['Tom is ten. ', gap({ shuffle: true })])], 'en'))).toEqual([
      'tf_shuffle',
    ]);
    expect(codes(doc([tfEx([gap(), ' Tom is ten.'])], 'en'))).toEqual(['tf_shape']);
    expect(codes(doc([tfEx(['A ', gap(), ' B ', gap({ gap: 'g2' })])], 'en'))).toContain(
      'tf_shape'
    );
  });

  it('третий вариант — только при notGiven', () => {
    const three = gap({ options: tfOptions('en', true), correct: 2 });
    expect(codes(doc([tfEx(['Tom is ten. ', three])], 'en'))).toEqual(['tf_options']);
    expect(codes(doc([tfEx(['Tom is ten. ', three], { notGiven: true })], 'en'))).toEqual([]);
  });

  it('неизвестный способ ответа по-прежнему ошибка', () => {
    expect(codes(doc([{ ...tfEx(['A ', gap()]), mode: 'quiz' }], 'en'))).toContain('bad_mode');
  });
});

describe('ученик и баллы', () => {
  const { exercises } = parseMarkup(TEXT, { lang: 'de' });
  const variant = { id: 'A', exercises };

  it('studentView: mode tf, варианты не перемешаны, верный не виден', () => {
    for (const seed of [1, 2, 3, 99]) {
      const ex = studentView(variant, seed).exercises[0];
      expect(ex.mode).toBe('tf');
      const g = ex.items[0].parts.find((p) => typeof p === 'object');
      expect(g.options).toEqual([
        { i: 0, text: 'Richtig' },
        { i: 1, text: 'Falsch' },
      ]);
      expect(JSON.stringify(ex)).not.toContain('correct');
    }
  });

  it('балл — 1 за верный, 0 за неверный, как у выбора', () => {
    const [g1, g2, g3] = exercises[0].items.map((it) => gapOf(it).gap);
    const r = scoreAnswers(variant, { [g1]: 0, [g2]: 0, [g3]: 0 }, 'de');
    expect(r.points).toBe(2);
    expect(r.maxPoints).toBe(3);
    expect(stats(variant)).toMatchObject({ gaps: 3, choice: 3, maxPoints: 3 });
    expect(listUnits(variant).map((u) => u.kind)).toEqual(['choice', 'choice', 'choice']);
  });

  it('старому приложению не нужен новый уровень; копия варианта сохраняет режим', () => {
    expect(needsNewApp(doc(exercises))).toBe(false);
    const copy = copyVariant(doc(exercises), 'A');
    const b = copy.content.variants[1].exercises[0];
    expect(b.mode).toBe('tf');
    expect(gapOf(b.items[0]).options).toEqual(['Richtig', 'Falsch']);
    expect(gapOf(b.items[0]).gap).not.toBe(gapOf(exercises[0].items[0]).gap);
    expect(codes(copy.content)).toEqual([]);
  });

  it('разбор: mode tf, ответ ученика и верный — подписями', () => {
    const [g1, g2] = exercises[0].items.map((it) => gapOf(it).gap);
    const r = studentReview(doc(exercises), { variant_id: 'A', answers: { [g1]: 0, [g2]: 0 } });
    const ex = r.exercises[0];
    expect(ex.mode).toBe('tf');
    expect(gapOf(ex.items[0])).toMatchObject({
      given: 'Richtig',
      answer: 'Richtig',
      verdict: 'correct',
    });
    expect(gapOf(ex.items[1])).toMatchObject({
      given: 'Richtig',
      answer: 'Falsch',
      verdict: 'wrong',
    });
    expect(gapOf(ex.items[2])).toMatchObject({ given: null, verdict: 'none' });
  });

  it('итоги учителя: «утверждение», предложение с ответом подписью', () => {
    const [g1] = exercises[0].items.map((it) => gapOf(it).gap);
    const att = { variant_id: 'A', answers: { [g1]: 1 }, submitted_at: '2026-12-17' };
    const stats = gapStats(doc(exercises), [att]);
    const row = stats.find((g) => g.gapId === g1);
    expect(row).toMatchObject({ tf: true, kind: 'choice', answer: 'Richtig' });
    expect(row.sentence).toBe('Anna wohnt in Berlin. [Richtig]');
    expect(row.topWrong).toMatchObject({ text: 'Falsch', value: 1 });
    const card = attemptReview(doc(exercises), att).gaps[0];
    expect(card).toMatchObject({ tf: true, given: 'Falsch', answer: 'Richtig', verdict: 'wrong' });
  });
});
