/**
 * Мотивация во время сессии (plan/new/session_motivation.md, Motivation 1)
 */
import { beforeEach, describe, expect, it } from '@jest/globals';
import {
  COMBO_PRAISE,
  FIXED_TITLE,
  PRAISE,
  SUPPORT,
  comboLabel,
  isMilestone,
  nextCombo,
  pickPhrase,
  pickPraise,
  pickSupport,
  stageRecap,
} from '../sessionMotivation';
import { useSessionMotivationStore } from '@/store/sessionMotivationStore';

/** Всегда одно и то же «случайное» число */
const fixedRand = (v: number) => () => v;

describe('комбо', () => {
  it('верный +1, ошибка — с нуля', () => {
    expect(nextCombo(4, true)).toBe(5);
    expect(nextCombo(4, false)).toBe(0);
  });
  it('отметки 3, 5, 10, дальше каждые 5', () => {
    const marks = Array.from({ length: 30 }, (_, i) => i + 1).filter(isMilestone);
    expect(marks).toEqual([3, 5, 10, 15, 20, 25, 30]);
  });
  it('подпись «N подряд!» — с 5', () => {
    expect(comboLabel(3)).toBeNull();
    expect(comboLabel(5)).toBe('5 подряд!');
    expect(comboLabel(7)).toBeNull();
    expect(comboLabel(15)).toBe('15 подряд!');
  });
});

describe('pickPhrase', () => {
  it('не повторяет прошлую фразу', () => {
    for (let i = 0; i < 20; i++) {
      const rand = fixedRand(i / 20);
      expect(pickPhrase(PRAISE, PRAISE[0], rand)).not.toBe(PRAISE[0]);
    }
  });
  it('rand близко к 1 — не выходит за список', () => {
    expect(PRAISE).toContain(pickPhrase(PRAISE, null, fixedRand(0.9999999)));
  });
});

describe('pickPraise', () => {
  const base = { fixed: false, combo: 1, praisedLast: false, last: null };
  it('исправленное слово — «Исправил!» важнее всего', () => {
    expect(pickPraise({ ...base, fixed: true, combo: 5 })).toEqual({
      title: FIXED_TITLE,
      kind: 'fixed',
    });
  });
  it('отметка комбо — фраза серии или «5 подряд!»', () => {
    expect(pickPraise({ ...base, combo: 5 }, fixedRand(0.1))).toEqual({
      title: '5 подряд!',
      kind: 'combo',
    });
    const p = pickPraise({ ...base, combo: 3 }, fixedRand(0.1));
    expect(p?.kind).toBe('combo');
    expect(COMBO_PRAISE).toContain(p?.title);
  });
  it('обычная похвала — примерно 1 из 3', () => {
    expect(pickPraise(base, fixedRand(0.2))?.kind).toBe('praise');
    expect(pickPraise(base, fixedRand(0.5))).toBeNull();
  });
  it('обычную похвалу два раза подряд не даём', () => {
    expect(pickPraise({ ...base, praisedLast: true }, fixedRand(0))).toBeNull();
  });
});

describe('pickSupport', () => {
  it('потерял серию ≥ 5 — про серию', () => {
    expect(pickSupport({ lostCombo: 7, last: null })).toBe('Серия была 7 — соберёшь снова');
  });
  it('иначе — фраза поддержки, не прошлая', () => {
    const s = pickSupport({ lostCombo: 2, last: SUPPORT[0] }, fixedRand(0));
    expect(SUPPORT).toContain(s);
    expect(s).not.toBe(SUPPORT[0]);
  });
});

describe('stageRecap', () => {
  it('без ошибок', () => {
    expect(stageRecap({ stage: 'test', firstTryCorrect: 10, firstTryTotal: 10, xp: 12 })).toEqual({
      title: 'Тест пройден',
      line: 'Без ошибок! · +12 опыта',
    });
  });
  it('с ошибками', () => {
    expect(stageRecap({ stage: 'test', firstTryCorrect: 8, firstTryTotal: 10, xp: 12 }).line).toBe(
      '8 из 10 с первого раза · +12 опыта'
    );
  });
  it('Карточки — только опыт', () => {
    expect(stageRecap({ stage: 'cards', firstTryCorrect: 0, firstTryTotal: 0, xp: 10 })).toEqual({
      title: 'Карточки пройдены',
      line: '+10 опыта',
    });
  });
  it('нечего сказать — строки нет', () => {
    expect(
      stageRecap({ stage: 'cards', firstTryCorrect: 0, firstTryTotal: 0, xp: 0 }).line
    ).toBeNull();
  });
});

describe('useSessionMotivationStore', () => {
  const store = () => useSessionMotivationStore.getState();
  const answer = (cardId: string, correct: boolean) =>
    store().recordAnswer({ cardId, correct }, fixedRand(0.9));

  beforeEach(() => {
    store().reset();
    store().startStage({ startedAt: 1, index: 0, stage: 'test', xp: 100 });
  });

  it('комбо растёт, сбрасывается на ошибке, лучшее запоминается', () => {
    answer('a', true);
    answer('b', true);
    const third = answer('c', true);
    expect(third).toMatchObject({ combo: 3, milestone: true, praiseKind: 'combo' });
    const miss = answer('d', false);
    expect(miss).toMatchObject({ combo: 0, milestone: false, praise: null, fixed: false });
    expect(miss.support).not.toBeNull();
    expect(store().bestCombo).toBe(3);
  });

  it('«Исправил!» — один раз на слово, на любом этапе', () => {
    answer('a', false);
    store().startStage({ startedAt: 1, index: 1, stage: 'listen', xp: 110 });
    const fixed = answer('a', true);
    expect(fixed).toMatchObject({ fixed: true, praise: FIXED_TITLE });
    expect(answer('a', true).fixed).toBe(false);
    expect(store().fixedCount).toBe(1);
  });

  it('комбо продолжается через этапы', () => {
    answer('a', true);
    answer('b', true);
    store().startStage({ startedAt: 1, index: 1, stage: 'listen', xp: 102 });
    expect(answer('c', true).combo).toBe(3);
  });

  it('первая попытка — только первый ответ на слово в этапе', () => {
    answer('a', false);
    answer('b', true);
    answer('a', true); // повтор ошибки в конце этапа
    expect(store().stageRecap(103)).toEqual({
      title: 'Тест пройден',
      line: '1 из 2 с первого раза · +3 опыта',
    });
  });

  it('повторная порция того же этапа счёт не сбрасывает', () => {
    answer('a', true);
    store().startStage({ startedAt: 1, index: 0, stage: 'test', xp: 150 });
    expect(store().stageRecap(101)?.line).toBe('Без ошибок! · +1 опыта');
  });

  it('новая сессия — всё с нуля', () => {
    answer('a', false);
    answer('b', true);
    store().startStage({ startedAt: 2, index: 0, stage: 'test', xp: 0 });
    expect(store()).toMatchObject({ combo: 0, bestCombo: 0, failed: {}, fixedCount: 0 });
    expect(answer('a', true).fixed).toBe(false);
  });

  it('последний отзыв — для панели ответа; новая сессия его стирает', () => {
    answer('a', false);
    expect(store().lastFeedback).toMatchObject({ praise: null, fixed: false });
    expect(store().lastFeedback?.support).not.toBeNull();
    const fixed = answer('a', true);
    expect(store().lastFeedback).toBe(fixed);
    store().startStage({ startedAt: 2, index: 0, stage: 'test', xp: 0 });
    expect(store().lastFeedback).toBeNull();
  });

  it('переход на следующий этап запоминает итог прошлого для экрана «Этап N из M»', () => {
    answer('a', true);
    answer('b', false);
    answer('b', true);
    store().startStage({ startedAt: 1, index: 1, stage: 'listen', xp: 103 });
    expect(store().prevRecap).toEqual({
      index: 1,
      title: 'Тест пройден',
      line: '1 из 2 с первого раза · +3 опыта',
    });
    // Повторный показ того же этапа (загрузка → экран) итог не теряет
    store().startStage({ startedAt: 1, index: 1, stage: 'listen', xp: 103 });
    expect(store().prevRecap?.index).toBe(1);
  });

  it('первый этап — итога нет', () => {
    expect(store().prevRecap).toBeNull();
  });
});
