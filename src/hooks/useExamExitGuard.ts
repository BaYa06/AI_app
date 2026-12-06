/**
 * Контроль выхода из приложения во время живого теста (plan/done/exam_lockdown.md, Exam 2).
 *
 * Запретить выход на iOS нельзя, поэтому хук только сообщает серверу:
 * - `away` — приложение ушло в фон (или открыто рядом с другим: iPad Split View, разделённый
 *   экран и плавающее окно на Android);
 * - `back` — вернулось. Сколько ученик отсутствовал, считает сервер: до 3 с прощается,
 *   дольше — попытка завершена, и хук вызывает onLeft с итогом.
 *
 * `inactive` (Пункт управления, шторка уведомлений, начатый и отменённый жест «домой») выходом
 * не считается — только `background`. На вебе react-native-web переводит AppState в
 * `background` по document.visibilitychange, отдельный код не нужен.
 *
 * Если `back` не дошёл (нет сети), сервер всё равно не даст ответить: get-question/answer
 * вернут 409 после льготы — это обрабатывает сам экран теста.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Dimensions,
  NativeEventEmitter,
  NativeModules,
  Platform,
  useWindowDimensions,
  type AppStateStatus,
} from 'react-native';
import { log } from '@/utils/logger';
import { getAccessToken } from '@/services/auth/session';
import { rawApiFetch } from '@/services/api/client';

export type ExamLeftReason = 'manual' | 'background' | 'relaunch';

/** Итог досрочно завершённой попытки — так его отдаёт сервер (attemptSummary в api/test.js). */
export type ExamAttemptSummary = {
  left: boolean;
  leftReason: ExamLeftReason | null;
  answered: number;
  correct: number;
  total: number;
  score: number;
};

/** Окно уже экрана — значит рядом открыто другое приложение (iPad Split View). */
const SPLIT_WIDTH_RATIO = 0.8;
/**
 * Запасная проверка для Android без нативного модуля: на телефоне окна стоят сверху и снизу,
 * меняется высота. Порог ниже ширины — высоту окна и так съедают строка состояния и панель
 * навигации (до ~15 %), а половина экрана — это ~50 %.
 */
const SPLIT_HEIGHT_RATIO = 0.6;

/** android/.../MultiWindowModule.kt — есть только в сборках с ним, в старых undefined. */
const MultiWindow: { isInMultiWindowMode(): Promise<boolean> } | undefined =
  Platform.OS === 'android' ? NativeModules.MultiWindow : undefined;

/** Сколько ждать уже отправленный `away`, прежде чем слать `back` (иначе `back` может прийти первым). */
const AWAY_WAIT_MS = 3000;

async function postExam(action: string, body: Record<string, unknown>) {
  const token = await getAccessToken();
  if (!token) throw new Error('Not authenticated');
  const res = await rawApiFetch(`test?action=${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
  return json;
}

/** Ученик сам завершил тест (кнопка «Завершить»). */
export function leaveExam(participantId: string): Promise<ExamAttemptSummary> {
  return postExam('leave', { participantId });
}

/** Android: разделённый экран / плавающее окно по данным системы (Activity.isInMultiWindowMode). */
function useAndroidMultiWindow(enabled: boolean) {
  const [inMultiWindow, setInMultiWindow] = useState(false);

  useEffect(() => {
    if (!enabled || !MultiWindow) return;
    let alive = true;
    const check = () =>
      MultiWindow.isInMultiWindowMode()
        .then((v) => alive && setInMultiWindow(v))
        .catch(() => {});
    check(); // ученик мог открыть тест уже в разделённом экране
    const emitter = new NativeEventEmitter(NativeModules.MultiWindow);
    const sub = emitter.addListener('multiWindowChanged', (e: { inMultiWindow: boolean }) =>
      setInMultiWindow(e.inMultiWindow)
    );
    // Событие могло прийти, пока JS спал в фоне, — перепроверить при возврате.
    const appSub = AppState.addEventListener('change', (next) => next === 'active' && check());
    return () => {
      alive = false;
      sub.remove();
      appSub.remove();
    };
  }, [enabled]);

  return enabled && inMultiWindow;
}

function useSplitView(enabled: boolean) {
  const window = useWindowDimensions();
  const androidMultiWindow = useAndroidMultiWindow(enabled);
  // На вебе окно браузера почти всегда уже экрана — там это не признак Split View.
  if (!enabled || Platform.OS === 'web') return false;
  if (MultiWindow) return androidMultiWindow;
  const screen = Dimensions.get('screen');
  if (window.width < screen.width * SPLIT_WIDTH_RATIO) return true;
  return Platform.OS === 'android' && window.height < screen.height * SPLIT_HEIGHT_RATIO;
}

type Options = {
  participantId: string;
  /** Контроль выхода включён учителем для этого теста */
  enabled: boolean;
  /** Попытка завершена из-за выхода — показать итог */
  onLeft: (summary: ExamAttemptSummary) => void;
};

/**
 * Возвращает `splitView: true`, пока приложение открыто рядом с другим, — экран теста прячет
 * вопрос и просит развернуть приложение; `checking` — пока сервер решает, продолжать ли.
 */
export function useExamExitGuard({ participantId, enabled, onLeft }: Options) {
  const splitView = useSplitView(enabled);
  const [checking, setChecking] = useState(false);

  const awayRef = useRef<Promise<unknown> | null>(null);
  const splitRef = useRef(splitView);
  splitRef.current = splitView;
  const onLeftRef = useRef(onLeft);
  onLeftRef.current = onLeft;

  const goAway = useCallback(
    (reason: 'background' | 'split') => {
      if (awayRef.current) return;
      // Ответ не нужен; ошибку глотаем — тогда `back` сам засчитает выход.
      awayRef.current = postExam('away', { participantId, reason }).catch(() => {});
    },
    [participantId]
  );

  const comeBack = useCallback(async () => {
    const pendingAway = awayRef.current;
    if (!pendingAway) return;
    awayRef.current = null;
    setChecking(true);
    try {
      await Promise.race([pendingAway, new Promise((r) => setTimeout(r, AWAY_WAIT_MS))]);
      const result = await postExam('back', { participantId });
      if (result.continue === false) {
        onLeftRef.current(result as ExamAttemptSummary);
        return;
      }
      // Вернулся из фона, но приложение всё ещё рядом с другим — снова «ушёл».
      if (splitRef.current) goAway('split');
    } catch (e) {
      // Нет сети — сервер не даст ответить после льготы (409 в get-question/answer).
      log.warn('ExamExitGuard', 'exam back failed', e);
    } finally {
      setChecking(false);
    }
  }, [participantId, goAway]);

  useEffect(() => {
    if (!enabled) return;
    const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next === 'background') goAway('background');
      else if (next === 'active') comeBack();
    });
    return () => sub.remove();
  }, [enabled, goAway, comeBack]);

  // Split View — тот же уход/возврат, только по ширине окна.
  useEffect(() => {
    if (!enabled) return;
    if (splitView) goAway('split');
    else comeBack();
  }, [enabled, splitView, goAway, comeBack]);

  return { splitView, checking };
}
