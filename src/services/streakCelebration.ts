/**
 * Праздник серии показывается обязательно — один раз в день, когда день засчитан.
 * @description Раньше праздник решали по «был ли сегодня уже активен» (lastActiveDate). Но день
 * засчитывает сервер по ответам ещё во время занятия, а метку ставят и выход «назад», и уход в фон,
 * и подгрузка статистики на главной — метка «съедалась» без показа, и человек видел +1 без анимации.
 * Теперь помним день, когда праздник действительно показали: пока не показан — показываем
 * на итогах занятия, а если до них не дошло, то на главной.
 */
import { readCache, writeCache } from './localCache';

const CACHE_NAME = 'streak_celebrated_day';

export function isStreakCelebrated(day: string): boolean {
  return readCache<string>(CACHE_NAME) === day;
}

export function markStreakCelebrated(day: string): void {
  writeCache(CACHE_NAME, day);
}

/** Сколько дней праздновать, или null — праздновать нечего / уже показали */
export function streakToCelebrate(ctx: {
  today: string;
  /** День, засчитанный сервером последним */
  lastActiveDate: string | null;
  currentStreak: number;
  celebrated: boolean;
}): number | null {
  if (ctx.celebrated || ctx.lastActiveDate !== ctx.today || ctx.currentStreak <= 0) return null;
  return ctx.currentStreak;
}
