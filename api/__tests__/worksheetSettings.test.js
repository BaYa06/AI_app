/**
 * Выдача теста: настройки, статус, вариант ученика (plan/new/test_builder.md, Tests 4–5).
 */
import { describe, expect, it } from '@jest/globals';

import { exitLocked, issueStatus, parseAssign, pickVariant } from '../_worksheet/settings.js';

const NOW = Date.parse('2026-12-15T10:00:00Z');
const inHours = (h) => new Date(NOW + h * 3600e3).toISOString();

describe('parseAssign', () => {
  it('задание со сроком: срок обязателен, время по желанию', () => {
    expect(parseAssign({ mode: 'homework' }, ['A'], NOW)).toEqual({ error: 'dueAt' });
    expect(parseAssign({ dueAt: inHours(-1) }, ['A'], NOW)).toEqual({ error: 'dueAt' });
    expect(parseAssign({ dueAt: inHours(24 * 181) }, ['A'], NOW)).toEqual({ error: 'dueAt' });
    const ok = parseAssign({ dueAt: inHours(48) }, ['A'], NOW);
    expect(ok.dueAt.toISOString()).toBe(inHours(48));
    expect(ok.settings).toEqual({
      mode: 'homework',
      timeLimitMin: null,
      variants: 'A',
      reveal: 'full',
      retake: false,
      exitControl: true,
      exitLock: false,
      closedAt: null,
    });
  });

  it('на уроке: время обязательно, общий конец = сейчас + время, срок из запроса не важен', () => {
    expect(parseAssign({ mode: 'live' }, ['A'], NOW)).toEqual({ error: 'timeLimitMin' });
    const ok = parseAssign({ mode: 'live', timeLimitMin: 10, dueAt: 'мусор' }, ['A', 'B'], NOW);
    expect(ok.dueAt.toISOString()).toBe('2026-12-15T10:10:00.000Z');
    expect(ok.settings).toMatchObject({ mode: 'live', timeLimitMin: 10, variants: 'random' });
  });

  it('время — целое от 1 до 180 минут', () => {
    for (const bad of [0, 181, 7.5, '10']) {
      expect(parseAssign({ mode: 'live', timeLimitMin: bad }, ['A'], NOW)).toEqual({
        error: 'timeLimitMin',
      });
    }
    expect(parseAssign({ mode: 'live', timeLimitMin: 1 }, ['A'], NOW).settings.timeLimitMin).toBe(
      1
    );
    expect(parseAssign({ mode: 'live', timeLimitMin: 180 }, ['A'], NOW).settings.timeLimitMin).toBe(
      180
    );
    expect(
      parseAssign({ dueAt: inHours(5), timeLimitMin: 25 }, ['A'], NOW).settings.timeLimitMin
    ).toBe(25);
  });

  it('варианты, разбор, флаги', () => {
    const base = { dueAt: inHours(5) };
    expect(parseAssign({ ...base, variants: 'C' }, ['A', 'B'], NOW)).toEqual({ error: 'variants' });
    expect(parseAssign({ ...base, variants: 'B' }, ['A', 'B'], NOW).settings.variants).toBe('B');
    expect(parseAssign({ ...base, reveal: 'all' }, ['A'], NOW)).toEqual({ error: 'reveal' });
    expect(parseAssign({ ...base, retake: 'yes' }, ['A'], NOW)).toEqual({ error: 'retake' });
    expect(parseAssign({ ...base, mode: 'exam' }, ['A'], NOW)).toEqual({ error: 'mode' });
    const s = parseAssign(
      { ...base, reveal: 'none', retake: true, exitControl: false },
      ['A'],
      NOW
    ).settings;
    expect(s).toMatchObject({ reveal: 'none', retake: true, exitControl: false });
  });
});

describe('issueStatus', () => {
  const hw = (mode, dueH, extra = {}) => ({ due_at: inHours(dueH), settings: { mode }, ...extra });

  it('урок: идёт до общего конца, потом закрыт', () => {
    expect(issueStatus(hw('live', 0.1), NOW)).toBe('running');
    expect(issueStatus(hw('live', -0.1), NOW)).toBe('closed');
  });

  it('задание: после срока — просрочено, но открыто', () => {
    expect(issueStatus(hw('homework', 5), NOW)).toBe('running');
    expect(issueStatus(hw('homework', -5), NOW)).toBe('overdue');
  });

  it('закрыто учителем и отменено', () => {
    expect(issueStatus(hw('homework', 5, { settings: { closedAt: inHours(0) } }), NOW)).toBe(
      'closed'
    );
    expect(issueStatus(hw('live', 5, { canceled_at: inHours(0) }), NOW)).toBe('canceled');
  });
});

describe('pickVariant', () => {
  it('выбранный учителем вариант — всем', () => {
    expect(pickVariant({ variants: 'B' }, ['A', 'B'], { A: 0, B: 9 }, 1)).toBe('B');
  });

  it('random — поровну: туда, где меньше попыток', () => {
    expect(pickVariant({ variants: 'random' }, ['A', 'B'], { A: 3, B: 2 }, 0)).toBe('B');
    expect(pickVariant({ variants: 'random' }, ['A', 'B'], { A: 2, B: 2 }, 0)).toBe('A');
    expect(pickVariant({ variants: 'random' }, ['A', 'B'], { A: 2, B: 2 }, 1)).toBe('B');
    expect(pickVariant({ variants: 'random' }, ['A', 'B', 'C'], {}, -4)).toBe('B');
  });
});

describe('«Выход завершает тест» (Tests 28)', () => {
  it('только на уроке и вместе с контролем выхода; не булево — 400', () => {
    const live = { mode: 'live', timeLimitMin: 10 };
    expect(parseAssign({ ...live, exitLock: true }, ['A'], NOW).settings.exitLock).toBe(true);
    expect(parseAssign(live, ['A'], NOW).settings.exitLock).toBe(false);
    expect(
      parseAssign({ ...live, exitLock: true, exitControl: false }, ['A'], NOW).settings.exitLock
    ).toBe(false);
    expect(parseAssign({ dueAt: inHours(5), exitLock: true }, ['A'], NOW).settings.exitLock).toBe(
      false
    );
    expect(parseAssign({ ...live, exitLock: 'да' }, ['A'], NOW)).toEqual({ error: 'exitLock' });
  });

  it('exitLocked читает настройки выдачи', () => {
    const s = { mode: 'live', exitControl: true, exitLock: true };
    expect(exitLocked({ settings: s })).toBe(true);
    expect(exitLocked({ settings: { ...s, mode: 'homework' } })).toBe(false);
    expect(exitLocked({ settings: { ...s, exitControl: false } })).toBe(false);
    expect(exitLocked({ settings: null })).toBe(false);
  });
});
