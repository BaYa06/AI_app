/**
 * «Собери предложение» (plan/new/test_builder.md, Tests 30, решение 20): модель, телефон,
 * приём ответов, проверка с долей балла, разбор.
 */
import { describe, expect, it } from '@jest/globals';

import { cleanAnswers } from '../_worksheet/attempt.js';
import { checkOrder, scoreAnswers } from '../_worksheet/check.js';
import {
  copyVariant,
  listOrderItems,
  parseMarkup,
  recommendedMinutes,
  stats,
  studentView,
  validate,
} from '../_worksheet/model.js';
import { filledCount, studentReview } from '../_worksheet/results.js';

const GESTERN = ['Ich', 'habe', 'gestern', 'meine', 'Freunde', 'angerufen.'];
const ICH = ['Ich', 'habe', 'meine', 'Freunde', 'gestern', 'angerufen.'];

const orderItem = (extra = {}) => ({
  id: 'i1',
  kind: 'order',
  prompt: 'Вчера я позвонил своим друзьям.',
  words: [...GESTERN],
  acceptOrders: [[...ICH]],
  distractors: ['habt'],
  comment: 'Глагол всегда на втором месте.',
  ...extra,
});
const orderDoc = (items = [orderItem()], exExtra = {}) => ({
  v: 1,
  lang: 'de',
  variants: [
    {
      id: 'A',
      exercises: [
        { id: 'e1', title: 'Собери предложения', mode: 'order', items, ...exExtra },
        ...parseMarkup('# Perfekt\n1. Du [hast] Englisch [gelernt]. (lernen)', {
          ids: { next: (p) => `${p}9${Math.random().toString(36).slice(2, 6)}` },
        }).exercises,
      ],
    },
  ],
});
const codes = (c) => validate(c).map((e) => e.code);
const answer = (w, done = true) => ({ w, done });

describe('«Собери предложение»: модель (Tests 30)', () => {
  it('хорошее упражнение — без ошибок; перевод можно скрыть', () => {
    expect(codes(orderDoc())).toEqual([]);
    expect(codes(orderDoc([orderItem({ prompt: '' })]))).toEqual(['no_prompt']);
    expect(codes(orderDoc([orderItem({ prompt: '' })], { hideTranslation: true }))).toEqual([]);
  });

  it('слова: от 2 до 15, без пробелов внутри', () => {
    expect(codes(orderDoc([orderItem({ words: ['Ja'], acceptOrders: [] })]))).toEqual([
      'few_words',
    ]);
    const many = Array.from({ length: 16 }, (_, i) => `w${i}`);
    expect(codes(orderDoc([orderItem({ words: many, acceptOrders: [] })]))).toEqual(['many_words']);
    expect(
      codes(orderDoc([orderItem({ words: ['Ich habe', 'Hunger'], acceptOrders: [] })]))
    ).toEqual(['bad_word']);
  });

  it('допустимые порядки — те же слова и без повторов', () => {
    expect(codes(orderDoc([orderItem({ acceptOrders: [['Ich', 'habe', 'Freunde']] })]))).toEqual([
      'order_words',
    ]);
    expect(codes(orderDoc([orderItem({ acceptOrders: [[...GESTERN]] })]))).toEqual(['dup_order']);
  });

  it('лишние слова: до 4, без повторов и не двойники слов предложения', () => {
    expect(codes(orderDoc([orderItem({ distractors: ['a', 'b', 'c', 'd', 'e'] })]))).toEqual([
      'too_many_distractors',
    ]);
    expect(codes(orderDoc([orderItem({ distractors: ['habt', 'habt'] })]))).toEqual([
      'dup_distractor',
    ]);
    expect(codes(orderDoc([orderItem({ distractors: ['habe'] })]))).toEqual([
      'distractor_is_answer',
    ]);
    // Регистр — часть плитки: «Gestern» не двойник «gestern»
    expect(codes(orderDoc([orderItem({ distractors: ['Gestern'] })]))).toEqual([]);
  });

  it('сборка только в упражнении «Собери», и там — только сборка', () => {
    const c = orderDoc();
    c.variants[0].exercises[1].items.push(orderItem({ id: 'i77' }));
    expect(codes(c)).toEqual(['bad_part']);
    const d = orderDoc([
      orderItem(),
      { id: 'i2', parts: ['Ich ', { gap: 'g1', kind: 'write', answers: ['bin'] }] },
    ]);
    expect(codes(d)).toEqual(['not_order']);
  });

  it('цифры: предложение — 1 балл, 45 с на совет по времени', () => {
    const v = orderDoc([orderItem(), orderItem({ id: 'i2' })]).variants[0];
    expect(stats(v)).toMatchObject({ gaps: 2, order: 2, maxPoints: 4 });
    // 2 × 30 с + 2 × 45 с = 150 с → 3 мин
    expect(recommendedMinutes(v)).toBe(3);
    expect(listOrderItems(v).map((o) => [o.number, o.index])).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });

  it('копия варианта: новые id, без parts и без «засчитано всем»', () => {
    const c = orderDoc([orderItem({ accepted: [['x']] })]);
    const out = copyVariant(c, 'A');
    const item = out.content.variants[1].exercises[0].items[0];
    expect(item.id).not.toBe('i1');
    expect(item).not.toHaveProperty('parts');
    expect(item.accepted).toBeUndefined();
    expect(item.words).toEqual(GESTERN);
  });
});

describe('«Собери предложение»: что видит телефон', () => {
  const view = (seed, exExtra) =>
    studentView(orderDoc(undefined, exExtra).variants[0], seed).exercises[0];

  it('перевод, число мест, все плитки со своими id; верного порядка нет', () => {
    const ex = view(3);
    expect(ex.mode).toBe('order');
    const item = ex.items[0];
    expect(item).toMatchObject({
      id: 'i1',
      kind: 'order',
      prompt: 'Вчера я позвонил своим друзьям.',
      slots: 6,
    });
    expect(item.tiles.map((t) => t.text).sort()).toEqual([...GESTERN, 'habt'].sort());
    expect(new Set(item.tiles.map((t) => t.id)).size).toBe(7);
    const json = JSON.stringify(item);
    for (const key of ['words', 'acceptOrders', 'comment', 'distractors']) {
      expect(json).not.toContain(key);
    }
  });

  it('порядок плиток стабилен у попытки и разный у разных; скрытый перевод не уходит', () => {
    expect(view(3).items[0].tiles).toEqual(view(3).items[0].tiles);
    const orders = new Set(
      [1, 2, 3, 4, 5, 6].map((s) =>
        view(s)
          .items[0].tiles.map((t) => t.text)
          .join()
      )
    );
    expect(orders.size).toBeGreaterThan(1);
    expect(view(3, { hideTranslation: true }).items[0]).not.toHaveProperty('prompt');
  });
});

describe('«Собери предложение»: приём ответов', () => {
  const clean = (input, items) => cleanAnswers(orderDoc(items), 'A', input);

  it('слова из своих плиток — принимаем, done только true', () => {
    expect(clean({ i1: answer(['Ich', 'habe'], false) }).answers).toEqual({
      i1: { w: ['Ich', 'habe'], done: false },
    });
    expect(clean({ i1: { w: ['Ich'], done: 'yes' } }).answers.i1.done).toBe(false);
  });

  it('чужое слово, лишний повтор, больше мест, не список — не принимаем', () => {
    expect(clean({ i1: answer(['Ich', 'bin']) })).toEqual({ answers: {}, dropped: 1 });
    expect(clean({ i1: answer(['habe', 'habe']) })).toEqual({ answers: {}, dropped: 1 });
    expect(clean({ i1: answer([...GESTERN, 'habt']) })).toEqual({ answers: {}, dropped: 1 });
    expect(clean({ i1: 'Ich habe' })).toEqual({ answers: {}, dropped: 1 });
  });

  it('повтор, который есть в плитках дважды, — можно; пусто — не храним', () => {
    const twice = orderItem({
      words: ['Die', 'Kinder', 'sehen', 'die', 'Katze', 'die'],
      acceptOrders: [],
      distractors: [],
    });
    expect(clean({ i1: answer(['die', 'die']) }, [twice]).answers.i1.w).toEqual(['die', 'die']);
    expect(clean({ i1: answer([]) })).toEqual({ answers: {}, dropped: 0 });
    expect(clean({ i1: null })).toEqual({ answers: {}, dropped: 0 });
  });

  it('заполнено — только собранные («Готово»), черновик не считается', () => {
    expect(filledCount({ i1: answer(['Ich']), g1: 'hast', i2: answer(['Ich'], false) })).toBe(2);
  });
});

describe('«Собери предложение»: проверка и баллы', () => {
  const item = orderItem();

  it('верный порядок и допустимый — 1 балл', () => {
    expect(checkOrder(item, answer(GESTERN))).toMatchObject({ verdict: 'correct', points: 1 });
    expect(checkOrder(item, answer(ICH))).toMatchObject({
      verdict: 'correct',
      points: 1,
      order: ICH,
    });
  });

  it('частично — доля слов на месте по ближайшему порядку, до десятых', () => {
    // Ich habe gestern Freunde meine angerufen. — ближе к основному: на местах 4 из 6 → 0.7
    const res = checkOrder(
      item,
      answer(['Ich', 'habe', 'gestern', 'Freunde', 'meine', 'angerufen.'])
    );
    expect(res).toMatchObject({
      verdict: 'partial',
      points: 0.7,
      right: 4,
      total: 6,
      order: GESTERN,
    });
  });

  it('всё или ничего — без частичного; ни одного на месте — ошибка; пусто — нет ответа', () => {
    const half = answer(['Ich', 'habe', 'gestern', 'Freunde', 'meine', 'angerufen.']);
    expect(checkOrder(item, half, { strict: true })).toMatchObject({ verdict: 'wrong', points: 0 });
    expect(checkOrder(item, answer(['habt', 'Ich']))).toMatchObject({
      verdict: 'wrong',
      points: 0,
    });
    expect(checkOrder(item, null)).toMatchObject({ verdict: 'none', points: 0 });
    expect(checkOrder(item, answer([]))).toMatchObject({ verdict: 'none' });
  });

  it('черновик проверяется так же; «засчитано всем» — верно с отметкой', () => {
    expect(checkOrder(item, answer(GESTERN, false)).verdict).toBe('correct');
    const odd = ['habe', 'Ich', 'gestern', 'meine', 'Freunde', 'angerufen.'];
    expect(checkOrder({ ...item, accepted: [odd] }, answer(odd))).toMatchObject({
      verdict: 'correct',
      accepted: true,
      points: 1,
    });
  });

  it('баллы попытки: сборка рядом с пропусками, strict из упражнения', () => {
    const c = orderDoc([orderItem(), orderItem({ id: 'i2' })]);
    const half = answer(['Ich', 'habe', 'gestern', 'Freunde', 'meine', 'angerufen.']);
    const res = scoreAnswers(c.variants[0], { i1: answer(GESTERN), i2: half }, 'de');
    expect(res).toMatchObject({ points: 1.7, maxPoints: 4, score: 43 });
    c.variants[0].exercises[0].strict = true;
    expect(scoreAnswers(c.variants[0], { i1: answer(GESTERN), i2: half }, 'de').points).toBe(1);
  });
});

describe('«Собери предложение»: разбор ученика', () => {
  it('слова с отметкой «на месте», верный порядок и комментарий', () => {
    const c = orderDoc();
    const given = ['Ich', 'habe', 'gestern', 'Freunde', 'meine', 'angerufen.'];
    const review = studentReview(c, { variant_id: 'A', answers: { i1: answer(given) } });
    const ex = review.exercises[0];
    expect(ex.mode).toBe('order');
    expect(ex.items[0]).toEqual({
      id: 'i1',
      kind: 'order',
      prompt: 'Вчера я позвонил своим друзьям.',
      given: given.map((text, i) => ({ text, ok: GESTERN[i] === text })),
      answer: GESTERN,
      verdict: 'partial',
      points: 0.7,
      comment: 'Глагол всегда на втором месте.',
    });
    // Пропуски соседнего упражнения — как раньше
    expect(review.exercises[1].items[0].parts.some((p) => typeof p === 'object')).toBe(true);
  });

  it('без ответа — пустой список и основной порядок', () => {
    const r = studentReview(orderDoc(), { variant_id: 'A', answers: {} });
    expect(r.exercises[0].items[0]).toMatchObject({ given: [], answer: GESTERN, verdict: 'none' });
  });
});
