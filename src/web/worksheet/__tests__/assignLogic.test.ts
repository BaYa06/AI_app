import { describe, expect, it } from '@jest/globals';
import {
  assignButtonText,
  assignErrorText,
  assignProblem,
  assignSummary,
  parseMinutes,
  toAssignInput,
  type AssignForm,
} from '../assignLogic';

const now = new Date(2026, 11, 15, 14, 15);
const form = (over: Partial<AssignForm> = {}): AssignForm => ({
  mode: 'live',
  timed: false,
  minutes: 20,
  variants: 'random',
  pickAll: true,
  picked: [],
  due: new Date(2026, 11, 18, 20, 0),
  reveal: 'full',
  retake: false,
  exitControl: true,
  ...over,
});
const ctx = { students: 24, errors: 0, now };

describe('assign logic (Tests 12)', () => {
  it('своё время 1–180', () => {
    expect(parseMinutes('25')).toBe(25);
    expect(parseMinutes(' 180 ')).toBe(180);
    expect(parseMinutes('0')).toBeNull();
    expect(parseMinutes('181')).toBeNull();
    expect(parseMinutes('12.5')).toBeNull();
    expect(parseMinutes('')).toBeNull();
  });

  it('что мешает выдать', () => {
    expect(assignProblem(form(), ctx)).toBeNull();
    expect(assignProblem(form(), { ...ctx, errors: 2 })).toMatch(/ошибки/);
    expect(assignProblem(form(), { ...ctx, students: 0 })).toMatch(/нет учеников/);
    expect(assignProblem(form({ pickAll: false }), ctx)).toMatch(/Отметь/);
    expect(assignProblem(form({ minutes: null }), ctx)).toMatch(/от 1 до 180/);
    // у задания время можно выключить
    expect(assignProblem(form({ mode: 'homework', minutes: null }), ctx)).toBeNull();
    expect(assignProblem(form({ mode: 'homework', timed: true, minutes: null }), ctx)).toMatch(
      /минут/
    );
    expect(
      assignProblem(form({ mode: 'homework', due: new Date(2026, 11, 15, 14, 0) }), ctx)
    ).toMatch(/Срок/);
    // на уроке срок не важен
    expect(assignProblem(form({ due: new Date(2020, 0, 1) }), ctx)).toBeNull();
  });

  it('запрос на сервер', () => {
    expect(toAssignInput('w1', form())).toEqual({
      worksheetId: 'w1',
      mode: 'live',
      timeLimitMin: 20,
      variants: 'random',
      reveal: 'full',
      retake: false,
      exitControl: true,
      userIds: null,
    });
    const hw = toAssignInput('w1', form({ mode: 'homework', pickAll: false, picked: ['s1'] }));
    expect(hw.timeLimitMin).toBeNull();
    expect(hw.dueAt).toBe(new Date(2026, 11, 18, 20, 0).toISOString());
    expect(hw.userIds).toEqual(['s1']);
    expect(toAssignInput('w1', form({ mode: 'homework', timed: true })).timeLimitMin).toBe(20);
  });

  it('тексты', () => {
    expect(assignButtonText('live', 24)).toBe('Начать тест · 24 ученикам');
    expect(assignButtonText('homework', 1)).toBe('Выдать 1 ученику');
    expect(assignSummary(form(), { now, variantIds: ['A', 'B'] })).toEqual([
      'На уроке, все начинают сейчас',
      '20 мин · общий конец в 14:35',
      'Варианты A, B — поровну',
    ]);
    expect(
      assignSummary(form({ mode: 'homework', variants: 'A' }), { now, variantIds: ['A', 'B'] })
    ).toEqual(['Задание: каждый проходит, когда удобно', 'Время не ограничено', 'Всем вариант A']);
    expect(assignErrorText('dueAt')).toMatch(/полгода/);
    expect(assignErrorText('x')).toBeNull();
  });
});
