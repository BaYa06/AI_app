/**
 * Очки рейтинга за ответ (api/progress.js, scoreAnswer).
 * Главный случай: сессия «Изучить» начинает новые слова с Карточек — они без очков поднимают
 * слово 0 → 1, и очко «новое слово» должен дать следующий верный Тест / «Собери слово».
 */
import { describe, expect, it, jest } from '@jest/globals';

jest.mock('../_db-init.js', () => ({ ensureDatabaseInitialized: async () => {} }));
jest.mock('../_auth.js', () => ({
  getAuthedUserId: async () => null,
  hasBearerSecret: () => false,
}));

const { applyAnswer, scoreAnswer } = require('../progress.js');

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 11, 12, 0, 0);
const fresh = { step: 0, nextReview: NOW, reviewScheduled: false, firstLearnedAt: null };

function answer(state, a, at = NOW) {
  const correct = a.mode === 'flashcard' ? a.selfRating >= 3 : a.correct;
  const next = applyAnswer(state, { correct, selfRating: a.selfRating, mode: a.mode }, at);
  const events = scoreAnswer({ timeSpentMs: 2000, ...a }, correct, state, next);
  const after = {
    step: next.step,
    nextReview: next.nextReview,
    reviewScheduled: next.reviewScheduled,
    firstLearnedAt: state.firstLearnedAt,
  };
  return { events, after };
}

const kinds = (events) => events.map((e) => e.kind);

describe('очки за новое слово', () => {
  it('сразу верный Тест по новому слову → +1 «new»', () => {
    expect(answer(fresh, { mode: 'test', correct: true }).events).toEqual([
      { kind: 'new', points: 1 },
    ]);
  });

  it('Карточки «Уверенно» очков не дают, но следующий верный Тест даёт «new»', () => {
    const card = answer(fresh, { mode: 'flashcard', selfRating: 4 });
    expect(card.events).toEqual([]);
    expect(card.after.step).toBe(1);

    const test = answer(card.after, { mode: 'test', correct: true }, NOW + 60_000);
    expect(kinds(test.events)).toEqual(['new']);
    // уровень не меняется: время повторения ещё не пришло
    expect(test.after.step).toBe(1);
  });

  it('«Собери слово» после Карточек тоже даёт «new» (дубль отбросит уникальный индекс)', () => {
    const card = answer(fresh, { mode: 'flashcard', selfRating: 3 });
    expect(kinds(answer(card.after, { mode: 'builder', correct: true }).events)).toEqual(['new']);
  });

  it('ошибка, Карточки и быстрый ответ очков не дают', () => {
    expect(answer(fresh, { mode: 'test', correct: false }).events).toEqual([]);
    expect(answer(fresh, { mode: 'flashcard', selfRating: 4 }).events).toEqual([]);
    expect(answer(fresh, { mode: 'test', correct: true, timeSpentMs: 300 }).events).toEqual([]);
  });

  it('слово на шаге 2 и выше «new» больше не получает', () => {
    const state = { step: 2, nextReview: NOW, reviewScheduled: true, firstLearnedAt: null };
    expect(kinds(answer(state, { mode: 'test', correct: true }).events)).toEqual([
      'review',
      'learned',
    ]);
  });
});

describe('очки за повторение', () => {
  it('повторение вовремя на шаге 1 → «review» (+ «new», если его ещё не было)', () => {
    const state = { step: 1, nextReview: NOW, reviewScheduled: true, firstLearnedAt: null };
    const { events } = answer(state, { mode: 'test', correct: true });
    expect(kinds(events)).toEqual(['new', 'review']);
  });

  it('повторение раньше срока очков за «review» не даёт', () => {
    const state = {
      step: 3,
      nextReview: NOW + 5 * DAY,
      reviewScheduled: true,
      firstLearnedAt: 'x',
    };
    expect(answer(state, { mode: 'test', correct: true }).events).toEqual([]);
  });
});
