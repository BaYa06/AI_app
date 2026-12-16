/**
 * Праздник серии на главной — если на итогах занятия он не показался (services/streakCelebration.ts):
 * ушёл из занятия «назад», свернул приложение, закрыл итоги сессии жестом, занимался в режиме без
 * праздника. День засчитан сервером, а праздника сегодня ещё не было — показываем здесь.
 * Ждёт, пока главная в фокусе и свободна, а очередь окон пуста — как «Заморозка спасла серию».
 */
import { useCallback, useEffect, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { useSettingsStore } from '@/store';
import { getLocalDateKey } from '@/services/StreakService';
import { isGateBusy, setGateOpen, subscribeGate } from '@/services/modalGate';
import { isStreakCelebrated, streakToCelebrate } from '@/services/streakCelebration';

/** Дать главной появиться после возврата с занятия; «Что нового» (1 с) подождёт праздник */
const SHOW_DELAY_MS = 600;

export function useStreakCelebrationOnHome({
  blocked,
}: {
  /** На главной открыто своё окно (поиск, меню, окно серии) */
  blocked: boolean;
}) {
  const isFocused = useIsFocused();
  const lastActiveDate = useSettingsStore((s) => s.streakCache.lastActiveDate);
  const currentStreak = useSettingsStore((s) => s.streakCache.currentStreak);
  const [count, setCount] = useState(0);
  const [visible, setVisible] = useState(false);
  const [gateTick, setGateTick] = useState(0);

  useEffect(() => subscribeGate(() => setGateTick((t) => t + 1)), []);

  useEffect(() => {
    if (visible || !isFocused || blocked) return;
    const pending = () => {
      const today = getLocalDateKey();
      return streakToCelebrate({
        today,
        lastActiveDate,
        currentStreak,
        celebrated: isStreakCelebrated(today),
      });
    };
    if (!pending() || isGateBusy('streakCelebration')) return;
    const timer = setTimeout(() => {
      const n = pending();
      if (!n || isGateBusy('streakCelebration')) return;
      // Очередь занимаем сразу: «Что нового» и заморозка в том же кадре уже не откроются
      setGateOpen('streakCelebration', true);
      setCount(n);
      setVisible(true);
    }, SHOW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [lastActiveDate, currentStreak, visible, isFocused, blocked, gateTick]);

  useEffect(() => {
    setGateOpen('streakCelebration', visible);
  }, [visible]);
  useEffect(() => () => setGateOpen('streakCelebration', false), []);

  const onClose = useCallback(() => setVisible(false), []);
  return { visible, streakCount: count, onClose };
}
