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
  listUnits,
  needsNewApp,
  orderToMarkup,
  toMarkup,
  parseMarkup,
  recommendedMinutes,
  stats,
  studentView,
  validate,
} from '../_worksheet/model.js';
import {
  attemptReview,
  compareGroups,
  filledCount,
  gapStats,
  planAccept,
  studentReview,
} from '../_worksheet/results.js';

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
      number: 1,
      prompt: 'Вчера я позвонил своим друзьям.',
      given: given.map((text, i) => ({ text, ok: GESTERN[i] === text })),
      answer: GESTERN,
      verdict: 'partial',
      points: 0.7,
      comment: 'Глагол всегда на втором месте.',
    });
    // Пропуски соседнего упражнения — как раньше, номера сквозные со сборкой
    const gap = review.exercises[1].items[0].parts.find((p) => typeof p === 'object');
    expect(gap.number).toBe(2);
  });

  it('без ответа — пустой список и основной порядок', () => {
    const r = studentReview(orderDoc(), { variant_id: 'A', answers: {} });
    expect(r.exercises[0].items[0]).toMatchObject({ given: [], answer: GESTERN, verdict: 'none' });
  });
});

describe('единицы проверки и итоги учителя (Tests 31)', () => {
  const HALF = ['Ich', 'habe', 'gestern', 'Freunde', 'meine', 'angerufen.'];
  // Ни одно слово не на месте ни в одном верном порядке
  const WRONG = ['habe', 'Ich', 'Freunde', 'gestern', 'angerufen.', 'meine'];
  const doc = () => orderDoc([orderItem(), orderItem({ id: 'i2', prompt: 'Второе.' })]);
  const gapId = (c) => c.variants[0].exercises[1].items[0].parts.find((p) => p.gap).gap;
  const att = (id, answers, extra = {}) => ({
    id,
    user_id: `u${id}`,
    variant_id: 'A',
    answers,
    submitted_at: '2026-12-16T10:00:00Z',
    ...extra,
  });

  it('listUnits: сборка и пропуски — сквозные номера в порядке документа', () => {
    const units = listUnits(doc().variants[0]);
    expect(units.map((u) => [u.kind, u.number, u.exercise, u.item])).toEqual([
      ['order', 1, 1, 1],
      ['order', 2, 1, 2],
      ['write', 3, 2, 1],
      ['write', 4, 2, 1],
    ]);
    expect(units[0].id).toBe('i1');
  });

  it('needsNewApp: банк или сборка — нужно новое приложение', () => {
    expect(needsNewApp(doc())).toBe(true);
    const old = doc();
    old.variants[0].exercises.shift();
    expect(needsNewApp(old)).toBe(false);
    old.variants[0].exercises[0].mode = 'bank';
    expect(needsNewApp(old)).toBe(true);
    expect(needsNewApp(null)).toBe(false);
  });

  it('«где ошибаются»: у сборки частично = half, частая неверная последовательность', () => {
    const c = doc();
    const rows = gapStats(c, [
      att('1', { i1: answer(GESTERN) }),
      att('2', { i1: answer(HALF) }),
      att('3', { i1: answer(WRONG) }),
      att('4', { i1: answer(WRONG) }),
      att('5', {}, { submitted_at: null }),
    ]);
    const row = rows.find((g) => g.gapId === 'i1');
    expect(row).toMatchObject({
      kind: 'order',
      number: 1,
      answer: GESTERN.join(' '),
      sentence: 'Вчера я позвонил своим друзьям.',
      accepted: [ICH.join(' ')],
      total: 4,
      correct: 1,
      half: 1,
      wrong: 2,
      none: 0,
      errorPct: 75,
      topWrong: { text: WRONG.join(' '), count: 2, value: WRONG },
    });
    // Пропуски — как раньше, но номера после сборок
    expect(rows.find((g) => g.gapId === gapId(c))).toMatchObject({ kind: 'write', number: 3 });
  });

  it('перевод скрыт — строка учителя — верный порядок', () => {
    const c = orderDoc([orderItem({ prompt: '' })], { hideTranslation: true });
    expect(gapStats(c, [])[0].sentence).toBe(GESTERN.join(' '));
  });

  it('«засчитать всем» для сборки: только те же слова, балл пересчитан, повтор — already', () => {
    const c = doc();
    const odd = ['habe', 'Ich', 'gestern', 'meine', 'Freunde', 'angerufen.'];
    const attempts = [att('1', { i1: answer(odd) }), att('2', { i1: answer(GESTERN) })];
    expect(planAccept(c, 'i1', ['Ich', 'habe'], attempts)).toEqual({ error: 'answer' });
    expect(planAccept(c, 'i1', [...GESTERN.slice(0, 5), 'habt'], attempts)).toEqual({
      error: 'answer',
    });
    expect(planAccept(c, 'i1', 'Ich habe', attempts)).toEqual({ error: 'answer' });
    expect(planAccept(c, 'i1', ICH, attempts)).toEqual({ error: 'already' });
    expect(planAccept(c, 'nope', odd, attempts)).toEqual({ error: 'gap' });

    const plan = planAccept(c, 'i1', odd, attempts);
    expect(plan.snapshot.variants[0].exercises[0].items[0].accepted).toEqual([odd]);
    expect(c.variants[0].exercises[0].items[0].accepted).toBeUndefined(); // исходный не тронут
    expect(plan.changes).toEqual([
      // было «частично» 0,7 из 4 → 18 %
      { attemptId: '1', userId: 'u1', oldScore: 18, score: 25, points: 1, maxPoints: 4 },
    ]);
    // В итогах засчитанный порядок — среди принятых
    expect(gapStats(plan.snapshot, [])[0].accepted).toContain(odd.join(' '));
  });

  it('пропуски «засчитать всем» — как раньше', () => {
    const c = doc();
    const plan = planAccept(c, gapId(c), 'habe', [att('1', { [gapId(c)]: 'habe' })]);
    expect(plan.changes).toHaveLength(1);
  });

  it('карточка ученика у учителя: сборка строкой, вердикт «частично»', () => {
    const review = attemptReview(doc(), att('1', { i1: answer(HALF) }));
    expect(review.maxPoints).toBe(4);
    expect(review.gaps[0]).toMatchObject({
      gapId: 'i1',
      number: 1,
      kind: 'order',
      sentence: 'Вчера я позвонил своим друзьям.',
      answer: GESTERN.join(' '),
      given: HALF.join(' '),
      verdict: 'partial',
      points: 0.7,
    });
    expect(review.gaps[1]).toMatchObject({ gapId: 'i2', given: null, verdict: 'none' });
    expect(review.gaps.map((g) => g.number)).toEqual([1, 2, 3, 4]);
  });

  it('«Сравнить группы» понимает сборку по id предложения', () => {
    const c = doc();
    const bad = Array.from({ length: 3 }, (_, i) => att(String(i), { i1: answer(WRONG) }));
    const good = Array.from({ length: 3 }, (_, i) => att(String(i), { i1: answer(GESTERN) }));
    const res = compareGroups([
      { homeworkId: 'h1', totals: {}, gaps: gapStats(c, bad) },
      { homeworkId: 'h2', totals: {}, gaps: gapStats(c, good) },
    ]);
    expect(res.gaps.find((g) => g.gapId === 'i1')).toMatchObject({
      kind: 'one',
      hardIn: 'h1',
      unit: 'order',
    });
  });
});

describe('разметка: банк и «Собери» (Tests 32)', () => {
  const TEXT = [
    '# Perfekt',
    '+ habt / gehören',
    'Du [hast] Englisch [gelernt].',
    '# Собери',
    '> Составь предложение',
    '1. Вчера я позвонил друзьям. = Ich habe gestern Freunde angerufen. | Ich habe Freunde gestern angerufen. + habt / hast',
    'Я дома. = Ich bin zu Hause.',
  ].join('\n');

  it('«+» — банк упражнения, «=» — предложение для сборки', () => {
    const { exercises, errors } = parseMarkup(TEXT);
    expect(errors).toEqual([]);
    expect(exercises[0]).toMatchObject({
      mode: 'bank',
      bank: { distractors: ['habt', 'gehören'] },
    });
    expect(exercises[1].mode).toBe('order');
    expect(exercises[1].hideTranslation).toBeUndefined();
    expect(exercises[1].items[0]).toEqual({
      id: expect.any(String),
      kind: 'order',
      prompt: 'Вчера я позвонил друзьям.',
      words: ['Ich', 'habe', 'gestern', 'Freunde', 'angerufen.'],
      acceptOrders: [['Ich', 'habe', 'Freunde', 'gestern', 'angerufen.']],
      distractors: ['habt', 'hast'],
    });
    expect(codes({ v: 1, lang: 'de', variants: [{ id: 'A', exercises }] })).toEqual([]);
  });

  it('туда и обратно: toMarkup → parseMarkup даёт то же', () => {
    const first = parseMarkup(TEXT).exercises;
    const again = parseMarkup(toMarkup(first)).exercises;
    const strip = (exs) => JSON.parse(JSON.stringify(exs, (k, v) => (k === 'id' ? undefined : v)));
    expect(strip(again)).toEqual(strip(first));
    expect(orderToMarkup({ kind: 'order', prompt: '', words: ['a', 'b'] })).toBe('= a b');
  });

  it('все строки без перевода («= …») — перевод скрыт', () => {
    const { exercises } = parseMarkup('# Собери\n= Ich bin hier.\n= Du bist da.');
    expect(exercises[0]).toMatchObject({ mode: 'order', hideTranslation: true });
  });

  it('пропуски и сборка в одном упражнении — ошибка строки; одно слово — ошибка', () => {
    const a = parseMarkup('# X\nDu [hast] x.\nПеревод = Ich bin.');
    expect(a.errors.map((e) => [e.line, e.code])).toEqual([[3, 'mixed']]);
    const b = parseMarkup('# X\nПеревод = Ich bin.\nDu [hast] x.');
    expect(b.errors.map((e) => [e.line, e.code])).toEqual([[3, 'mixed']]);
    const c = parseMarkup('# X\nПеревод = Ich');
    expect(c.errors.map((e) => e.code)).toEqual(['few_words']);
    const d = parseMarkup('# X\nПеревод = Ich bin.\n+ habt');
    expect(d.errors.map((e) => e.code)).toEqual(['bank_in_order']);
  });

  it('«=» внутри предложения с пропуском — это пропуск, как раньше', () => {
    const { exercises, errors } = parseMarkup('2 + 2 = [4]');
    expect(errors).toEqual([]);
    expect(exercises[0].mode).toBeUndefined();
  });
});

describe('Tests 37.1: продолжение строкой «…» и большая буква', () => {
  const HEUTE = ['Heute', 'kann', 'ich', 'nicht', 'kommen.'];
  const ICH_HEUTE = ['Ich', 'kann', 'heute', 'nicht', 'kommen.'];

  it('строки «… | порядок» и «… + лишнее» дополняют предложение над ними', () => {
    const { exercises, errors } = parseMarkup(
      [
        '# Modalverben',
        'Сегодня я не могу прийти. = Heute kann ich nicht kommen.',
        '… | Ich kann heute nicht kommen.',
        '… + könnt',
        '... + kannst / konnte',
        '| Kommen kann ich heute nicht.',
        'Мы хотим пойти в кино. = Wir wollen ins Kino gehen.',
      ].join('\n')
    );
    expect(errors).toEqual([]);
    const [first, second] = exercises[0].items;
    expect(first.acceptOrders).toEqual([ICH_HEUTE, ['Kommen', 'kann', 'ich', 'heute', 'nicht.']]);
    expect(first.distractors).toEqual(['könnt', 'kannst', 'konnte']);
    expect(second.acceptOrders).toBeUndefined();
    expect(exercises[0].mode).toBe('order');
  });

  it('в одной строке-продолжении — и порядок, и лишние', () => {
    const { exercises } = parseMarkup(
      'П. = Heute kann ich nicht kommen.\n… | Ich kann heute nicht kommen. + könnt'
    );
    expect(exercises[0].items[0]).toMatchObject({
      acceptOrders: [ICH_HEUTE],
      distractors: ['könnt'],
    });
  });

  it('«…» без предложения-сборки над ним — ошибка строки', () => {
    const { errors } = parseMarkup('# A\n1. Du [hast] Englisch gelernt.\n… + habt');
    expect(errors.map((e) => [e.line, e.code])).toEqual([[3, 'no_order_above']]);
  });

  it('«…» без | и + — обычная строка (многоточие в предложении с пропуском)', () => {
    const { exercises, errors } = parseMarkup('… und dann [ging] er.');
    expect(errors).toEqual([]);
    expect(exercises[0].items[0].parts[0]).toBe('… und dann ');
  });

  it('допустимый порядок с другой большой буквой — те же плитки', () => {
    const doc = orderDoc([orderItem({ words: [...HEUTE], acceptOrders: [[...ICH_HEUTE]] })]);
    expect(codes(doc)).not.toContain('order_words');
    // «Heute» и «heute» — одна плитка: повтор порядка ловится и без учёта буквы
    const dup = orderDoc([
      orderItem({ words: [...HEUTE], acceptOrders: [['heute', ...HEUTE.slice(1)]] }),
    ]);
    expect(codes(dup)).toContain('dup_order');
  });

  it('ученик собрал допустимый порядок плиткой «Heute» в середине — верно', () => {
    const item = orderItem({ words: [...HEUTE], acceptOrders: [[...ICH_HEUTE]], distractors: [] });
    const res = checkOrder(item, answer(['Ich', 'kann', 'Heute', 'nicht', 'kommen.']));
    expect(res).toMatchObject({ verdict: 'correct', points: 1, order: ICH_HEUTE });
    const review = studentReview(orderDoc([item]), {
      variant_id: 'A',
      answers: { i1: answer(['Ich', 'kann', 'Heute', 'kommen.', 'nicht']) },
    });
    expect(review.exercises[0].items[0].given.map((g) => g.ok)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  it('«засчитать всем» принимает тот же набор плиток с другой буквой', () => {
    const doc = orderDoc([orderItem({ words: [...HEUTE], acceptOrders: [], distractors: [] })]);
    const res = planAccept(doc, 'i1', ['Nicht', 'kommen.', 'kann', 'ich', 'heute'], []);
    expect(res.error).toBeUndefined();
  });
});
