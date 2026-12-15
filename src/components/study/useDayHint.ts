/**
 * Подсказка в итогах: сессия закончена, а день ещё не засчитан — сколько осталось
 * (plan/new/streak_freeze_display.md, Freeze 6). С 15.12.2026 новые слова тоже засчитывают день.
 * Решает сервер (`getUserStats`: today_counted, today_need, today_left). Спрашиваем чуть позже:
 * последние ответы сессии уходят на сервер в фоне.
 */
import { useEffect, useState } from 'react';
import { StreakService } from '@/services/StreakService';
import { pluralize } from '@/utils';

const ASK_DELAY_MS = 1500;

export function useDayHint(enabled: boolean): string | null {
  const [hint, setHint] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const timer = setTimeout(async () => {
      const stats = await StreakService.fetchUserStats();
      if (!active || !stats || stats.today_counted !== false) return;
      const left = stats.today_left ?? 0;
      if (left <= 0) return;
      if (stats.today_need === 'new') {
        const words = pluralize(left, 'новое слово', 'новых слова', 'новых слов');
        setHint(`До зачёта дня — ещё ${left} ${words}`);
      } else if (stats.today_need === 'review') {
        setHint(`До зачёта дня — повтори ещё ${left} из тех, что ждут`);
      }
    }, ASK_DELAY_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [enabled]);
  return hint;
}
