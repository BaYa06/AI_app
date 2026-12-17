/**
 * Диалог (plan/new/test_builder.md, этап 11, Tests 47): строки без пропуска, «Имя: реплика»,
 * перевод под репликой, фразы в банке до 150 знаков, совместимость со старым приложением.
 */
import { describe, expect, it } from '@jest/globals';

import { cleanAnswers } from '../_worksheet/attempt.js';
import { scoreAnswers } from '../_worksheet/check.js';
import { attemptReview, gapStats, studentReview } from '../_worksheet/results.js';
import {
  listUnits,
  needsNewApp,
  parseMarkup,
  studentView,
  toMarkup,
  validate,
} from '../_worksheet/model.js';

// Как приходит из ChatGPT: жирные имена, курсивный перевод, ремарка
const RESTAURANT = `# Im Restaurant
> Setze die Sätze ein.
**Kellner:** Guten Abend! Haben Sie reserviert?
*Добрый вечер! Вы бронировали?*
**Gast:** Ja, [auf den Namen Müller].
*Да, на имя Мюллер.*
**Kellner:** Bitte, hier ist die Karte.
*(später)*
**Kellner:** Was möchten Sie trinken?
**Gast:** [Ein Glas Wasser, bitte.]
**Kellner:** Und zum Essen?
**Gast:** Ich nehme [die Suppe].
+ Die Rechnung, bitte / Ich habe keinen Hunger`;

const doc = (exercises, lang = 'de') => ({ v: 1, lang, variants: [{ id: 'A', exercises }] });
const codes = (content) => validate(content).map((e) => e.code);
const gapsOf = (item) => item.parts.filter((p) => typeof p === 'object');

describe('разметка диалога', () => {
  const { exercises, errors } = parseMarkup(RESTAURANT, { lang: 'de' });
  const ex = exercises[0];

  it('реплики с именами, перевод, ремарка, строки без пропуска', () => {
    expect(errors).toEqual([]);
    expect(ex).toMatchObject({ layout: 'dialog', mode: 'bank' });
    expect(ex.items).toHaveLength(8);
    expect(ex.items[0]).toMatchObject({
      speaker: 'Kellner',
      parts: ['Guten Abend! Haben Sie reserviert?'],
      translation: 'Добрый вечер! Вы бронировали?',
      context: true,
    });
    expect(ex.items[1].speaker).toBe('Gast');
    expect(ex.items[1].translation).toBe('Да, на имя Мюллер.');
    expect(gapsOf(ex.items[1])[0].answers).toEqual(['auf den Namen Müller']);
    // Ремарка — строка без имени
    expect(ex.items[3]).toMatchObject({ parts: ['(später)'], context: true });
    expect(ex.items[3].speaker).toBeUndefined();
    // Реплика целиком — пропуск, без пустого текста перед ним
    expect(ex.items[5].parts).toHaveLength(1);
    expect(ex.bank.distractors).toEqual(['Die Rechnung, bitte', 'Ich habe keinen Hunger']);
    expect(JSON.stringify(ex)).not.toContain('**');
    expect(JSON.stringify(ex)).not.toMatch(/_line|_tr|_remark/);
  });

  it('нумерация — только пропуски; документ без ошибок; разметка туда-обратно', () => {
    const d = doc(exercises);
    expect(listUnits(d.variants[0]).map((u) => u.number)).toEqual([1, 2, 3]);
    expect(codes(d)).toEqual([]);
    const again = parseMarkup(toMarkup(exercises), { lang: 'de' });
    expect(again.errors).toEqual([]);
    const strip = (exs) => JSON.stringify(exs).replace(/"(gap|id)":"[^"]+"/g, '');
    expect(strip(again.exercises)).toBe(strip(exercises));
  });

  it('«Beispiel:» и время «10:30» не делают упражнение диалогом', () => {
    const one = parseMarkup('Beispiel: Ich [bin] hier.\nDu [bist] da.\nEr [ist] dort.');
    expect(one.exercises[0].layout).toBeUndefined();
    expect(one.exercises[0].items[0].parts[0]).toBe('Beispiel: Ich ');
    const time = parseMarkup('10:30 Uhr: Ich [gehe].\n10:45 Uhr: Du [gehst].');
    expect(time.exercises[0].layout).toBeUndefined();
    // Без диалога «(…)» под строкой — не перевод, а строка без пропуска
    const plain = parseMarkup('Ich [bin] hier.\n(Я здесь.)');
    expect(plain.exercises[0].items[1]).toMatchObject({ parts: ['(Я здесь.)'], context: true });
  });

  it('упражнение из одних строк без пропуска — ошибки строк, упражнения нет', () => {
    const r = parseMarkup('Hallo.\nWie geht es?');
    expect(r.exercises).toEqual([]);
    expect(r.errors.map((e) => [e.line, e.code])).toEqual([
      [1, 'no_gap'],
      [2, 'no_gap'],
    ]);
  });

  it('в «Собери» строка без пропуска — ошибка; в «Верно / неверно» — можно', () => {
    const order = parseMarkup('Я дома. = Ich bin zu Hause.\nNur Text.');
    expect(order.errors.map((e) => e.code)).toEqual(['no_gap']);
    const tf = parseMarkup('Lies den Text.\nAnna ist hier. = T', { lang: 'en' });
    expect(tf.errors).toEqual([]);
    expect(tf.exercises[0].mode).toBe('tf');
    expect(tf.exercises[0].items[0].context).toBe(true);
    expect(codes(doc(tf.exercises, 'en'))).toEqual([]);
  });
});

describe('validate', () => {
  const base = () => parseMarkup(RESTAURANT, { lang: 'de' }).exercises;

  it('строка без пропуска с пропуском, пустая, длинное имя и перевод, вид у «Собери»', () => {
    const ex = base();
    ex[0].items[0].parts.push({ gap: 'gx', kind: 'write', answers: ['a'] });
    expect(codes(doc(ex))).toContain('context_gap');
    const e2 = base();
    e2[0].items[0].parts = [' '];
    e2[0].items[1].speaker = 'x'.repeat(25);
    e2[0].items[2].translation = 'x'.repeat(201);
    expect(codes(doc(e2))).toEqual(['empty_line', 'long_speaker', 'long_translation']);
    const order = parseMarkup('Я дома. = Ich bin zu Hause.').exercises;
    order[0].layout = 'dialog';
    expect(codes(doc(order))).toEqual(['bad_layout']);
  });

  it('хотя бы один вопрос; фраза в банке до 150, «пишет» — до 60', () => {
    const ex = base();
    ex[0].items = ex[0].items.filter((it) => it.context);
    expect(codes(doc(ex))).toEqual(expect.arrayContaining(['no_questions']));
    const long = base();
    gapsOf(long[0].items[1])[0].answers = ['x'.repeat(150)];
    expect(codes(doc(long))).toEqual([]);
    gapsOf(long[0].items[1])[0].answers = ['x'.repeat(151)];
    expect(codes(doc(long))).toEqual(['long_answer']);
    const write = parseMarkup(`Ich [${'x'.repeat(61)}].`).exercises;
    expect(codes(doc(write))).toEqual(['long_answer']);
  });
});

describe('ученик', () => {
  const { exercises } = parseMarkup(RESTAURANT, { lang: 'de' });
  const variant = { id: 'A', exercises };

  it('новое приложение: имя, строки без пропуска; перевод — только если учитель показывает', () => {
    const view = studentView(variant, 7, { v: 3 }).exercises[0];
    expect(view.layout).toBe('dialog');
    expect(view.items[0]).toMatchObject({ speaker: 'Kellner', context: true });
    expect(view.items[0].translation).toBeUndefined();
    const shown = studentView(
      { id: 'A', exercises: [{ ...exercises[0], showTranslation: true }] },
      7,
      {
        v: 3,
      }
    ).exercises[0];
    expect(shown.items[0].translation).toBe('Добрый вечер! Вы бронировали?');
  });

  it('старое приложение: имя в тексте, перевод — подсказкой, без новых полей', () => {
    const ex = { ...exercises[0], showTranslation: true };
    const view = studentView({ id: 'A', exercises: [ex] }, 7, { v: 2 }).exercises[0];
    expect(view.layout).toBeUndefined();
    expect(view.items[0]).toEqual({
      id: ex.items[0].id,
      hint: 'Добрый вечер! Вы бронировали?',
      parts: ['Kellner: Guten Abend! Haben Sie reserviert?'],
    });
    expect(view.items[5].parts[0]).toBe('Gast: ');
    expect(needsNewApp(doc(exercises))).toBe(true); // банк — уровень 2, как раньше
  });

  it('ответ-фраза до 150 знаков не обрезается, проверка точная', () => {
    const d = doc(exercises);
    const [g1, g2] = listUnits(variant).map((u) => u.id);
    const phrase = 'Ein Glas Wasser, bitte.';
    const { answers } = cleanAnswers(d, 'A', { [g1]: 'x'.repeat(200), [g2]: phrase });
    expect(answers[g1]).toHaveLength(150);
    expect(answers[g2]).toBe(phrase);
    expect(scoreAnswers(variant, { [g2]: phrase }, 'de').points).toBe(1);
  });

  it('разбор: реплики с именем, номера пропусков сквозные', () => {
    const [, g2] = listUnits(variant).map((u) => u.id);
    const r = studentReview(doc(exercises), {
      variant_id: 'A',
      answers: { [g2]: 'Ein Glas Wasser, bitte.' },
    });
    const ex = r.exercises[0];
    expect(ex.layout).toBe('dialog');
    expect(ex.items[5]).toMatchObject({ speaker: 'Gast' });
    expect(ex.items[5].parts[0]).toMatchObject({ number: 2, verdict: 'correct' });
    const old = studentReview(doc(exercises), { variant_id: 'A', answers: {} }, { v: 2 });
    expect(old.exercises[0].items[5].parts[0]).toBe('Gast: ');
  });

  it('итоги учителя: пропуск с именем говорящего, строки без пропуска не видны', () => {
    const [g1, g2] = listUnits(variant).map((u) => u.id);
    const att = {
      variant_id: 'A',
      answers: { [g2]: 'Ich habe keinen Hunger' },
      submitted_at: '2026-12-17',
    };
    const rows = gapStats(doc(exercises), [att]);
    expect(rows).toHaveLength(3);
    expect(rows.find((g) => g.gapId === g2)).toMatchObject({
      sentence: 'Gast: [Ein Glas Wasser, bitte.]',
      topWrong: { text: 'Ich habe keinen Hunger' },
    });
    const card = attemptReview(doc(exercises), att).gaps;
    expect(card.map((g) => g.number)).toEqual([1, 2, 3]);
    expect(card.find((g) => g.gapId === g1).sentence).toBe('Gast: Ja, [auf den Namen Müller].');
  });
});
