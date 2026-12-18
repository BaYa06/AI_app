import { describe, expect, it } from '@jest/globals';
import {
  assignButtonText,
  earlierGroups,
  initialGroups,
  assignErrorText,
  assignProblem,
  assignSummary,
  SCREEN_GUARD_NOTE,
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
  exitLock: true,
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
      exitLock: true,
      userIds: null,
    });
    // Замок — только на уроке и вместе с контролем выхода (Tests 28)
    expect(toAssignInput('w1', form({ mode: 'homework' })).exitLock).toBe(false);
    expect(toAssignInput('w1', form({ exitControl: false })).exitLock).toBe(false);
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
      'Вышел из приложения дольше 3 секунд — тест для него закончится',
      'Варианты A, B — поровну',
    ]);
    expect(
      assignSummary(form({ mode: 'homework', variants: 'A' }), { now, variantIds: ['A', 'B'] })
    ).toEqual(['Задание: каждый проходит, когда удобно', 'Время не ограничено', 'Всем вариант A']);
    expect(assignErrorText('dueAt')).toMatch(/полгода/);
    expect(assignErrorText('x')).toBeNull();
  });
});

describe('несколько групп (Tests 26)', () => {
  const today = new Date('2026-12-15T10:00:00Z');
  const soon = new Date('2026-12-18T10:00:00Z');

  it('группы при открытии: ?courseId=, курс теста, единственный курс', () => {
    expect(initialGroups('c2', 'c1', ['c1', 'c2'])).toEqual(['c2']);
    expect(initialGroups('чужой', 'c1', ['c1', 'c2'])).toEqual(['c1']);
    expect(initialGroups(null, null, ['c1'])).toEqual(['c1']);
    expect(initialGroups(null, null, ['c1', 'c2'])).toEqual([]);
  });

  it('несколько групп — groups со своими сроками, без учеников', () => {
    const f = form({ mode: 'homework', due: soon, pickAll: false, picked: ['s1'] });
    const other = new Date('2026-12-20T10:00:00Z');
    const input = toAssignInput('w1', f, ['c1', 'c2'], { c2: other });
    expect(input.userIds).toBeNull();
    expect(input.courseId).toBeUndefined();
    expect(input.groups).toEqual([
      { courseId: 'c1', dueAt: soon.toISOString() },
      { courseId: 'c2', dueAt: other.toISOString() },
    ]);
  });

  it('одна группа — courseId и ученики', () => {
    const input = toAssignInput('w1', form({ pickAll: false, picked: ['s1'] }), ['c1']);
    expect(input.courseId).toBe('c1');
    expect(input.groups).toBeUndefined();
    expect(input.userIds).toEqual(['s1']);
  });

  it('проверки групп', () => {
    const hw = form({ mode: 'homework', due: soon });
    expect(assignProblem(hw, { students: null, errors: 0, now: today, groups: 0 })).toBe(
      'Выбери группу'
    );
    expect(assignProblem(form(), { students: null, errors: 0, now: today, groups: 2 })).toMatch(
      /одна группа/
    );
    expect(
      assignProblem(hw, { students: null, errors: 0, now: today, groups: 2, dues: [soon, soon] })
    ).toBeNull();
    expect(
      assignProblem(hw, { students: null, errors: 0, now: today, groups: 2, dues: [soon, today] })
    ).toMatch(/Срок уже прошёл/);
  });

  it('кнопка и прежние группы', () => {
    expect(assignButtonText('homework', 0, 3)).toBe('Выдать 3 группам');
    const issue = (courseId: string, courseTitle: string, status = 'closed') =>
      ({ courseId, courseTitle, status }) as never;
    expect(
      earlierGroups(
        [issue('c1', 'A2'), issue('c2', 'B1'), issue('c2', 'B1'), issue('c3', 'C1', 'canceled')],
        ['c1']
      )
    ).toEqual(['B1']);
  });
});

describe('защита теста (Tests 90)', () => {
  it('учитель знает, что в браузере скриншоты не запретить', () => {
    expect(SCREEN_GUARD_NOTE).toMatch(/В браузере их не запретить/);
    expect(SCREEN_GUARD_NOTE).toMatch(/один раз/);
  });
});
