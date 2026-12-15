import { describe, expect, it } from '@jest/globals';
import type { ResultStudent } from '../../data/worksheet';
import {
  awayNow,
  formatLeft,
  progressPct,
  secondsLeft,
  sortForMonitor,
  sortForResults,
  studentBadge,
  studentProgressText,
} from '../liveLogic';

const st = (over: Partial<ResultStudent>): ResultStudent => ({
  userId: 'u',
  name: 'Алия',
  status: 'writing',
  variant: 'A',
  filled: 10,
  total: 40,
  score: null,
  points: null,
  startedAt: null,
  deadlineAt: null,
  submittedAt: null,
  minutes: null,
  awayCount: 0,
  away: false,
  ...over,
});

describe('live monitor logic (Tests 13)', () => {
  it('время', () => {
    expect(secondsLeft('2026-12-15T10:10:00.000Z', Date.parse('2026-12-15T10:00:00.000Z'))).toBe(
      600
    );
    expect(secondsLeft('2026-12-15T10:00:00.000Z', Date.parse('2026-12-15T10:05:00.000Z'))).toBe(0);
    expect(formatLeft(605)).toBe('10:05');
    expect(formatLeft(9)).toBe('0:09');
    expect(formatLeft(3720)).toBe('1:02:00');
  });

  it('подписи', () => {
    expect(studentBadge(st({ status: 'submitted', score: 82 }))).toEqual({
      label: 'Сдал · 82 %',
      tone: 'success',
    });
    expect(studentBadge(st({ away: true })).label).toBe('Вне приложения');
    expect(studentBadge(st({ status: 'not_started' })).label).toBe('Не открыл');
    expect(studentProgressText(st({}))).toBe('заполнено 10 из 40');
    expect(studentProgressText(st({ status: 'submitted', minutes: 12 }))).toBe('сдал за 12 мин');
    expect(progressPct(st({}))).toBe(25);
    expect(progressPct(st({ status: 'submitted' }))).toBe(100);
  });

  it('порядок на мониторе и в итогах', () => {
    const list = [
      st({ name: 'Сдал', status: 'submitted', score: 90 }),
      st({ name: 'Много', filled: 30 }),
      st({ name: 'Мало', filled: 2 }),
      st({ name: 'Вышел', away: true, filled: 20 }),
      st({ name: 'Нет', status: 'not_started', filled: 0, total: null }),
    ];
    expect(sortForMonitor(list).map((s) => s.name)).toEqual([
      'Вышел',
      'Мало',
      'Много',
      'Нет',
      'Сдал',
    ]);
    expect(sortForResults(list, 'score')[0].name).toBe('Сдал');
    expect(sortForResults(list, 'status')[0].name).toBe('Сдал');
    expect(sortForResults(list, 'name')[0].name).toBe('Вышел');
    expect(awayNow(list)).toBe(1);
  });
});
