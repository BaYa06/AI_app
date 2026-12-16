/**
 * Контроль выхода в тесте с пропусками (plan/new/test_builder.md, Tests 18): приложение ушло в фон —
 * `worksheet-away`, вернулось — `worksheet-back`. Сколько отсутствовал и считать ли выход (дольше
 * 3 с), решает сервер; учитель видит «вне приложения» и счётчик. Тест при этом не прерывается.
 *
 * Как в экзамене (useExamExitGuard): `inactive` (Пункт управления, шторка) выходом не считается,
 * `back` ждёт уже отправленный `away`, иначе может прийти первым.
 *
 * «Выход завершает тест» (Tests 28): если отсутствие было дольше 3 с, сервер на `back` сдаёт тест
 * и отвечает ended — тогда onEnded (экран переходит к результату).
 */
import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { NeonService } from '@/services/NeonService';
import { log } from '@/utils/logger';

export function useWorksheetPresence(homeworkId: string, enabled: boolean, onEnded?: () => void) {
  const awayRef = useRef<Promise<unknown> | null>(null);
  const endedRef = useRef(onEnded);
  endedRef.current = onEnded;

  useEffect(() => {
    if (!enabled) return undefined;
    const onChange = (state: AppStateStatus) => {
      if (state === 'background' && !awayRef.current) {
        awayRef.current = NeonService.worksheetPresence(homeworkId, 'away').catch(() => null);
      } else if (state === 'active' && awayRef.current) {
        const sent = awayRef.current;
        awayRef.current = null;
        sent
          .then(() => NeonService.worksheetPresence(homeworkId, 'back'))
          .then((res) => {
            if (res.ended) endedRef.current?.();
          })
          .catch((e) => log.warn('Worksheet', 'back failed', e));
      }
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [homeworkId, enabled]);
}
