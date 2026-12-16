/**
 * Состояние мотивации сессии «Изучить» (plan/new/session_motivation.md, решение 4): комбо, лучшее комбо,
 * слова с ошибкой, счёт текущего этапа, последние фразы. Только в памяти: этапы сменяются через
 * navigation.replace, а протаскивать счётчики через route.params неудобно. Ключ — session.startedAt:
 * пришла сессия с другим startedAt — всё с нуля. Логика фраз — services/sessionMotivation.ts.
 */
import { create } from 'zustand';
import type { SessionStage } from '@/types/navigation';
import {
  nextCombo,
  isMilestone,
  pickPraise,
  pickSupport,
  stageRecap,
  type PraiseKind,
} from '@/services/sessionMotivation';

interface StageState {
  index: number;
  stage: SessionStage;
  /** Опыт (счётчик ответов дня) на старте этапа */
  xpStart: number;
  /** Слова, на которые в этом этапе уже отвечали: первая попытка — только первый ответ */
  seen: Record<string, true>;
  firstTryCorrect: number;
  firstTryTotal: number;
}

/** Что показать после ответа */
export interface AnswerFeedback {
  combo: number;
  /** Комбо дошло до отметки 3, 5, 10, 15… */
  milestone: boolean;
  /** Заголовок панели вместо «Верно!»; null — обычное «Верно!» */
  praise: string | null;
  praiseKind: PraiseKind | null;
  /** Строка под «Не совсем»; null — верный ответ */
  support: string | null;
  /** Слово с ошибкой в этой сессии отвечено верно */
  fixed: boolean;
}

interface SessionMotivationState {
  startedAt: number | null;
  combo: number;
  bestCombo: number;
  /** Слова с ошибкой в этой сессии, ещё не исправленные */
  failed: Record<string, true>;
  fixedCount: number;
  stage: StageState | null;
  lastPraise: string | null;
  lastSupport: string | null;
  praisedLast: boolean;
  /** Отзыв на последний ответ — его показывает панель ответа (Motivation 4) */
  lastFeedback: AnswerFeedback | null;
  /**
   * Итог прошлого этапа для экрана «Этап N из M» (Motivation 5): считается в момент перехода,
   * потому что новый этап сразу начинает свой счёт. index — этап, перед которым его показывать.
   */
  prevRecap: { index: number; title: string; line: string | null } | null;

  /** Сессия с другим startedAt — всё с нуля; та же — ничего не меняется */
  startSession: (startedAt: number) => void;
  /** Начало этапа. Повторные порции того же этапа (ошибки) счёт этапа не сбрасывают. */
  startStage: (ctx: { startedAt: number; index: number; stage: SessionStage; xp: number }) => void;
  /** Ответ на этапе с правильным/неправильным ответом (не Карточки — решение 3) */
  recordAnswer: (ctx: { cardId: string; correct: boolean }, rand?: () => number) => AnswerFeedback;
  /** Итог текущего этапа (решение 19); xpNow — счётчик ответов дня сейчас */
  stageRecap: (xpNow: number) => { title: string; line: string | null } | null;
  reset: () => void;
}

const EMPTY = {
  startedAt: null,
  combo: 0,
  bestCombo: 0,
  failed: {},
  fixedCount: 0,
  stage: null,
  lastPraise: null,
  lastSupport: null,
  praisedLast: false,
  lastFeedback: null,
  prevRecap: null,
} satisfies Partial<SessionMotivationState>;

export const useSessionMotivationStore = create<SessionMotivationState>((set, get) => ({
  ...EMPTY,

  startSession: (startedAt) => {
    if (get().startedAt === startedAt) return;
    set({ ...EMPTY, startedAt });
  },

  startStage: ({ startedAt, index, stage, xp }) => {
    get().startSession(startedAt);
    const prev = get().stage;
    if (prev?.index === index) return;
    set({
      stage: { index, stage, xpStart: xp, seen: {}, firstTryCorrect: 0, firstTryTotal: 0 },
      prevRecap:
        prev && prev.index < index
          ? {
              index,
              ...stageRecap({
                stage: prev.stage,
                firstTryCorrect: prev.firstTryCorrect,
                firstTryTotal: prev.firstTryTotal,
                xp: Math.max(0, xp - prev.xpStart),
              }),
            }
          : null,
    });
  },

  recordAnswer: ({ cardId, correct }, rand = Math.random) => {
    const s = get();
    const combo = nextCombo(s.combo, correct);
    const fixed = correct && s.failed[cardId] === true;

    const failed = { ...s.failed };
    if (fixed) delete failed[cardId];
    if (!correct) failed[cardId] = true;

    let stage = s.stage;
    if (stage && !stage.seen[cardId]) {
      stage = {
        ...stage,
        seen: { ...stage.seen, [cardId]: true },
        firstTryTotal: stage.firstTryTotal + 1,
        firstTryCorrect: stage.firstTryCorrect + (correct ? 1 : 0),
      };
    }

    const praise = correct
      ? pickPraise({ fixed, combo, praisedLast: s.praisedLast, last: s.lastPraise }, rand)
      : null;
    const support = correct ? null : pickSupport({ lostCombo: s.combo, last: s.lastSupport }, rand);

    const feedback: AnswerFeedback = {
      combo,
      milestone: correct && isMilestone(combo),
      praise: praise?.title ?? null,
      praiseKind: praise?.kind ?? null,
      support,
      fixed,
    };

    set({
      lastFeedback: feedback,
      combo,
      bestCombo: Math.max(s.bestCombo, combo),
      failed,
      fixedCount: s.fixedCount + (fixed ? 1 : 0),
      stage,
      lastPraise: praise?.title ?? s.lastPraise,
      lastSupport: support ?? s.lastSupport,
      // «Не два раза подряд» — только про обычную похвалу; ошибка тоже разрывает «подряд»
      praisedLast: praise?.kind === 'praise',
    });

    return feedback;
  },

  stageRecap: (xpNow) => {
    const st = get().stage;
    if (!st) return null;
    return stageRecap({
      stage: st.stage,
      firstTryCorrect: st.firstTryCorrect,
      firstTryTotal: st.firstTryTotal,
      xp: Math.max(0, xpNow - st.xpStart),
    });
  },

  reset: () => set({ ...EMPTY }),
}));

/** Отзыв на последний ответ для панели ответа; вне сессии — null (панель как раньше) */
export function useAnswerFeedback(inSession: boolean): AnswerFeedback | null {
  return useSessionMotivationStore((s) => (inSession ? s.lastFeedback : null));
}
