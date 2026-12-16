/**
 * Праздник серии — один раз в день, когда день засчитан (services/streakCelebration.ts)
 */
import { describe, expect, it, jest } from '@jest/globals';

jest.mock('../localCache', () => ({ readCache: () => undefined, writeCache: () => {} }));
import { streakToCelebrate } from '../streakCelebration';

const base = {
  today: '2026-12-16',
  lastActiveDate: '2026-12-16',
  currentStreak: 4,
  celebrated: false,
};

describe('streakToCelebrate', () => {
  it('день засчитан, праздника ещё не было — празднуем текущую серию', () => {
    expect(streakToCelebrate(base)).toBe(4);
  });
  it('уже показали сегодня — нет', () => {
    expect(streakToCelebrate({ ...base, celebrated: true })).toBeNull();
  });
  it('сегодня день ещё не засчитан — нет', () => {
    expect(streakToCelebrate({ ...base, lastActiveDate: '2026-12-15' })).toBeNull();
    expect(streakToCelebrate({ ...base, lastActiveDate: null })).toBeNull();
  });
  it('серия 0 — нет', () => {
    expect(streakToCelebrate({ ...base, currentStreak: 0 })).toBeNull();
  });
});
