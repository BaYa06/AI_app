/** «Собери предложение» на телефоне (plan/new/test_builder.md, Tests 35) */
import { describe, expect, it } from '@jest/globals';
import {
  addOrderWord,
  cleanOrderWords,
  compactAnswers,
  filledCount,
  listViewGaps,
  listViewOrders,
  mergeAnswers,
  mistakesOnly,
  orderAnswer,
  orderFieldLabel,
  orderFieldText,
  orderReviewLabel,
  orderStatus,
  orderTileState,
  orderVerdictText,
  removeOrderWord,
  reviewCounts,
  submitConfirm,
  unitCount,
  type ReviewExercise,
  type ReviewOrderItem,
  type ViewOrderItem,
  type WorksheetView,
} from '../worksheet';

const ITEM: ViewOrderItem = {
  id: 'i2',
  kind: 'order',
  prompt: 'Я вижу кошку.',
  slots: 4,
  tiles: [
    { id: 't3', text: 'die' },
    { id: 't1', text: 'Ich' },
    { id: 't5', text: 'der' },
    { id: 't2', text: 'sehe' },
    { id: 't4', text: 'Katze.' },
  ],
};

const VIEW: WorksheetView = {
  id: 'A',
  exercises: [
    {
      id: 'e1',
      title: '',
      instruction: '',
      items: [{ id: 'i1', parts: ['Ich ', { gap: 'g1', kind: 'write' }, ' müde.'] }],
    },
    { id: 'e2', title: '', instruction: '', mode: 'order', items: [ITEM] },
    {
      id: 'e3',
      title: '',
      instruction: '',
      items: [{ id: 'i3', parts: [{ gap: 'g2', kind: 'write' }, ' gut.'] }],
    },
  ],
};

describe('номера и «Заполнено»', () => {
  it('номера сквозные: пропуск 1, предложение 2, пропуск 3', () => {
    expect(listViewGaps(VIEW).map((g) => [g.gap.gap, g.number])).toEqual([
      ['g1', 1],
      ['g2', 3],
    ]);
    expect(listViewOrders(VIEW).map((o) => [o.item.id, o.number])).toEqual([['i2', 2]]);
    expect(unitCount(VIEW)).toBe(3);
  });

  it('черновик не считается заполненным, собранное — считается', () => {
    expect(filledCount(VIEW, { g1: 'bin', i2: { w: ['Ich'], done: false } })).toBe(1);
    expect(filledCount(VIEW, { g1: 'bin', i2: { w: ['Ich'], done: true } })).toBe(2);
  });
});

describe('плитки и места', () => {
  it('плитка встаёт в первое пустое место; мест нет — null', () => {
    let w: string[] = [];
    for (const t of ['Ich', 'sehe', 'die', 'Katze.']) w = addOrderWord(ITEM, w, t) ?? w;
    expect(w).toEqual(['Ich', 'sehe', 'die', 'Katze.']);
    expect(addOrderWord(ITEM, w, 'der')).toBeNull();
  });

  it('уже стоящую плитку второй раз не поставить', () => {
    expect(addOrderWord(ITEM, ['Ich'], 'Ich')).toBeNull();
  });

  it('вернуть слово — места справа сдвигаются', () => {
    expect(removeOrderWord(['Ich', 'sehe', 'die'], 1)).toEqual(['Ich', 'die']);
  });

  it('одинаковые слова — разные плитки по порядку', () => {
    const twice: ViewOrderItem = {
      ...ITEM,
      slots: 3,
      tiles: [
        { id: 't1', text: 'sehr' },
        { id: 't2', text: 'gut' },
        { id: 't3', text: 'sehr' },
      ],
    };
    const tiles = orderTileState(twice, ['sehr', 'sehr']);
    expect(tiles.map((t) => [t.id, t.place])).toEqual([
      ['t1', 0],
      ['t2', null],
      ['t3', 1],
    ]);
    expect(addOrderWord(twice, ['sehr', 'sehr'], 'sehr')).toBeNull();
  });

  it('чужие слова и лишние повторы из старого черновика отбрасываются', () => {
    expect(cleanOrderWords(ITEM, ['Ich', 'bin', 'Ich', 'sehe'])).toEqual(['Ich', 'sehe']);
  });
});

describe('ответ и подписи', () => {
  it('правка — черновик, пусто — ответа нет', () => {
    expect(orderAnswer(['Ich'])).toEqual({ w: ['Ich'], done: false });
    expect(orderAnswer(['Ich'], true)).toEqual({ w: ['Ich'], done: true });
    expect(orderAnswer([])).toBeNull();
  });

  it('поле в списке: собрать / собираешь / собрано', () => {
    expect(orderStatus(undefined)).toBe('empty');
    expect(orderFieldText(undefined, 4)).toBe('Нажми, чтобы собрать');
    expect(orderFieldText({ w: ['Ich', 'sehe'], done: false }, 4)).toBe('Собираешь… 2 из 4');
    const done = { w: ['Ich', 'sehe', 'die', 'Katze.'], done: true };
    expect(orderFieldText(done, 4)).toBe('Ich sehe die Katze.');
    expect(orderFieldLabel(2, done, 4)).toBe('Предложение 2: собрано. Ich sehe die Katze.');
    expect(orderFieldLabel(2, undefined, 4)).toBe(
      'Предложение 2, не собрано. Нажми, чтобы собрать'
    );
  });

  it('черновик сборки сохраняется и сливается с серверным', () => {
    const local = { i2: { w: ['Ich'], done: false } };
    expect(mergeAnswers({ g1: 'bin' }, local)).toEqual({ g1: 'bin', ...local });
    expect(compactAnswers({ g1: '', i2: { w: [], done: false } })).toEqual({});
  });

  it('окно сдачи считает вопросы, если есть сборка', () => {
    expect(submitConfirm(2, true).title).toBe('Осталось 2 вопроса без ответа');
    expect(submitConfirm(0, true).message).toMatch(/^Все вопросы заполнены/);
    expect(submitConfirm(1).title).toBe('Осталось 1 пустой пропуск');
  });
});

describe('разбор после сдачи', () => {
  const ex: ReviewExercise[] = [
    {
      id: 'e2',
      title: '',
      instruction: '',
      mode: 'order',
      items: [
        {
          id: 'i2',
          kind: 'order',
          number: 2,
          given: [{ text: 'Ich', ok: true }],
          answer: ['Ich', 'sehe', 'die', 'Katze.'],
          verdict: 'partial',
          points: 0.3,
        },
        {
          id: 'i4',
          kind: 'order',
          given: [],
          answer: ['Gut.'],
          verdict: 'correct',
          points: 1,
        },
      ],
    },
  ];

  it('частично считается как полбалла, верная сборка — не ошибка', () => {
    expect(reviewCounts(ex)).toEqual({ correct: 1, half: 1, wrong: 0, none: 0 });
    expect(mistakesOnly(ex)[0].items.map((x) => x.id)).toEqual(['i2']);
  });

  it('оценка и подпись для VoiceOver', () => {
    const item: ReviewOrderItem = {
      id: 'i2',
      kind: 'order',
      number: 2,
      prompt: 'Я вижу кошку.',
      given: [
        { text: 'Ich', ok: true },
        { text: 'die', ok: false },
        { text: 'sehe', ok: false },
        { text: 'Katze.', ok: true },
      ],
      answer: ['Ich', 'sehe', 'die', 'Katze.'],
      verdict: 'partial',
      points: 0.5,
      comment: 'Глагол на втором месте.',
    };
    expect(orderVerdictText(item)).toBe('0,5 из 1');
    expect(orderReviewLabel(item)).toBe(
      'Предложение 2: частично, 0,5 из 1. Перевод: Я вижу кошку. Ты собрал: Ich die sehe Katze. ' +
        'На месте 2 из 4. Правильно: Ich sehe die Katze. Учитель: Глагол на втором месте.'
    );
    const none: ReviewOrderItem = { ...item, given: [], verdict: 'none', points: 0 };
    expect(orderVerdictText(none)).toBe('не собрано');
    expect(orderReviewLabel({ ...item, verdict: 'correct', points: 1, comment: undefined })).toBe(
      'Предложение 2: верно. Перевод: Я вижу кошку. Ты собрал: Ich die sehe Katze.'
    );
  });
});
