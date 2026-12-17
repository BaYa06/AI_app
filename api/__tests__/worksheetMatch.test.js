/**
 * Сопоставление (plan/new/test_builder.md, этап 12, Tests 53): «a -> b» и две колонки из Excel →
 * пары банка с layout 'match'; validate; ученик и разбор; старое приложение видит обычный банк.
 */
import { describe, expect, it } from '@jest/globals';

import { scoreAnswers } from '../_worksheet/check.js';
import { gapStats, studentReview } from '../_worksheet/results.js';
import {
  listUnits,
  needsNewApp,
  parseMarkup,
  studentView,
  toMarkup,
  validate,
} from '../_worksheet/model.js';

const WORDS = `# Tiere
> Соедини слово и перевод.
1. der Hund -> собака
2. die Katze → кошка
3. der Kater -> кошка
4. der Vogel -> птица
+ рыба / корова`;

const doc = (exercises, lang = 'de') => ({ v: 1, lang, variants: [{ id: 'A', exercises }] });
const codes = (content) => validate(content).map((e) => e.code);
const gapOf = (item) => item.parts.find((p) => typeof p === 'object');
const leftOf = (item) =>
  item.parts
    .filter((p) => typeof p === 'string')
    .join('')
    .trim();

describe('разметка сопоставления', () => {
  it('стрелки «->» и «→» → пары банка; повторы ответов — отдельные плитки', () => {
    const { exercises, errors } = parseMarkup(WORDS, { lang: 'de' });
    expect(errors).toEqual([]);
    const ex = exercises[0];
    expect(ex).toMatchObject({
      mode: 'bank',
      layout: 'match',
      instruction: 'Соедини слово и перевод.',
    });
    expect(ex.items.map(leftOf)).toEqual(['der Hund', 'die Katze', 'der Kater', 'der Vogel']);
    expect(ex.items.map((it) => gapOf(it).answers)).toEqual([
      ['собака'],
      ['кошка'],
      ['кошка'],
      ['птица'],
    ]);
    expect(ex.bank.distractors).toEqual(['рыба', 'корова']);
    expect(codes(doc(exercises))).toEqual([]);
    const tiles = studentView({ id: 'A', exercises }, 1).exercises[0].bank.map((t) => t.text);
    expect(tiles.filter((t) => t === 'кошка')).toHaveLength(2);
  });

  it('предложения: начало -> конец, ответ-фраза', () => {
    const { exercises, errors } = parseMarkup(
      '# Sätze\nWenn es regnet, -> bleibe ich zu Hause.\nIch lerne Deutsch, -> weil ich in Berlin arbeite.\nKannst du mir -> bitte helfen?'
    );
    expect(errors).toEqual([]);
    expect(gapOf(exercises[0].items[1]).answers).toEqual(['weil ich in Berlin arbeite.']);
    expect(codes(doc(exercises))).toEqual([]);
  });

  it('две колонки из Excel (табуляция в каждой строке) — пары; иначе табуляция — пробел', () => {
    const r = parseMarkup('# Farben\nrot\tкрасный\nblau\tсиний\ngrün\tзелёный');
    expect(r.errors).toEqual([]);
    expect(r.exercises[0].layout).toBe('match');
    expect(gapOf(r.exercises[0].items[2]).answers).toEqual(['зелёный']);
    const mixed = parseMarkup('# P\nIch [bin]\thier.\nDu [bist] da.');
    expect(mixed.exercises[0].layout).toBeUndefined();
    expect(mixed.exercises[0].items[0].parts[2]).toBe(' hier.');
  });

  it('две стрелки и строки со скобками — не пары; смешивать нельзя', () => {
    const forms = parseMarkup('# F\ngehen -> ging -> gegangen\nIch [bin] hier.');
    expect(forms.exercises[0].layout).toBeUndefined();
    expect(forms.exercises[0].items[0].context).toBe(true);
    const mix = parseMarkup('# M\nder Hund -> собака\nIch [bin] hier.\nDu [bist] da.');
    expect(mix.errors.map((e) => [e.line, e.code])).toEqual([
      [3, 'mixed_match'],
      [4, 'mixed_match'],
    ]);
    const before = parseMarkup('# M\nIch [bin] hier.\nder Hund -> собака');
    expect(before.errors.map((e) => e.code)).toEqual(['mixed_match']);
  });

  it('разметка туда-обратно', () => {
    const { exercises } = parseMarkup(WORDS, { lang: 'de' });
    const back = toMarkup(exercises);
    expect(back).toContain('der Hund -> собака');
    const again = parseMarkup(back, { lang: 'de' });
    expect(again.errors).toEqual([]);
    const strip = (exs) => JSON.stringify(exs).replace(/"(gap|id)":"[^"]+"/g, '');
    expect(strip(again.exercises)).toBe(strip(exercises));
  });
});

describe('validate', () => {
  it('3–12 пар, у пары один ответ справа, только с банком', () => {
    const two = parseMarkup('a -> b\nc -> d').exercises;
    expect(codes(doc(two))).toEqual(['match_few']);
    const many = parseMarkup(
      Array.from({ length: 13 }, (_, i) => `w${i} -> t${i}`).join('\n')
    ).exercises;
    expect(codes(doc(many))).toEqual(['match_many']);
    const bad = parseMarkup(WORDS, { lang: 'de' }).exercises;
    bad[0].items[0].parts.push(' x');
    expect(codes(doc(bad))).toEqual(['match_shape']);
    const noBank = parseMarkup(WORDS, { lang: 'de' }).exercises;
    delete noBank[0].mode;
    expect(codes(doc(noBank))).toEqual(['bad_layout']);
  });
});

describe('ученик', () => {
  const { exercises } = parseMarkup(WORDS, { lang: 'de' });
  const variant = { id: 'A', exercises };

  it('новое приложение — layout match; старое — обычный банк', () => {
    expect(studentView(variant, 1, { v: 3 }).exercises[0]).toMatchObject({
      layout: 'match',
      mode: 'bank',
    });
    const old = studentView(variant, 1, { v: 2 }).exercises[0];
    expect(old.layout).toBeUndefined();
    expect(old.mode).toBe('bank');
    expect(old.items[0].parts[0]).toBe('der Hund ');
    expect(needsNewApp(doc(exercises))).toBe(true);
  });

  it('балл — 1 за пару, без полбалла; разбор и итоги', () => {
    const [g1, g2, g3] = listUnits(variant).map((u) => u.id);
    const answers = { [g1]: 'собака', [g2]: 'кошка', [g3]: 'рыба' };
    const r = scoreAnswers(variant, answers, 'de');
    expect(r.points).toBe(2);
    expect(r.maxPoints).toBe(4);
    expect(scoreAnswers(variant, { [g1]: 'собаки' }, 'de').points).toBe(0);
    const review = studentReview(doc(exercises), { variant_id: 'A', answers });
    expect(review.exercises[0].layout).toBe('match');
    const rows = gapStats(doc(exercises), [{ variant_id: 'A', answers, submitted_at: 'x' }]);
    expect(rows.find((g) => g.gapId === g3)).toMatchObject({
      sentence: 'der Kater → [кошка]',
      topWrong: { text: 'рыба' },
    });
  });
});
