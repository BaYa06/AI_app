/**
 * Мотивация во время сессии «Изучить» (plan/new/session_motivation.md, Motivation 1):
 * комбо (верные ответы подряд), похвала на верный ответ, поддержка после ошибки, «Исправил!»
 * и итог этапа. Здесь — только чистые функции и фразы; состояние сессии —
 * в store/sessionMotivationStore.ts.
 */
import type { SessionStage } from '@/types/navigation';

/** С какого числа комбо видно в шапке (решение 8) */
export const COMBO_VISIBLE_FROM = 3;

/** Обычная похвала — вместо «Верно!» (решение 13). Без эмодзи, на «ты». */
export const PRAISE = [
  'Отлично!',
  'Точно!',
  'Так держать!',
  'Это слово уже твоё',
  'Легко!',
  'Супер!',
  'Молодец!',
  'Запомнил!',
  'В точку!',
  'Здорово!',
  'Именно так!',
  'Ты молодец!',
  'Чисто!',
  'Блестяще!',
  'Уверенно!',
  'Прекрасно!',
] as const;

/** Похвала на отметке комбо (решение 12.2). Число подставляется в первую фразу. */
export const COMBO_PRAISE = [
  'Ты в ударе!',
  'Не остановить!',
  'Отличный темп!',
  'Так держать — серия растёт!',
  'Огонь!',
] as const;

/** Строка под «Не совсем» (решение 15) */
export const SUPPORT = [
  'Ничего, оно вернётся в конце — запомнишь',
  'Ошибки — часть запоминания',
  'Сейчас запомнишь',
  'Это слово ещё встретится — будет легче',
  'Нормально — так слова и запоминаются',
  'Посмотри ответ — в следующий раз получится',
] as const;

export const FIXED_TITLE = 'Исправил!';

/** Комбо после ответа: верный +1, ошибка — с нуля (решение 7) */
export function nextCombo(combo: number, correct: boolean): number {
  return correct ? combo + 1 : 0;
}

/** Отметки 3, 5, 10, дальше каждые 5 (решение 9) */
export function isMilestone(combo: number): boolean {
  return combo === 3 || combo === 5 || (combo >= 10 && combo % 5 === 0);
}

/** Подпись «5 подряд!» рядом с плашкой — на отметках от 5 (решение 9) */
export function comboLabel(combo: number): string | null {
  return combo >= 5 && isMilestone(combo) ? `${combo} подряд!` : null;
}

/** Случайная фраза из списка, но не та же, что в прошлый раз (решения 13, 15) */
export function pickPhrase(
  list: readonly string[],
  last: string | null,
  rand: () => number = Math.random
): string {
  const pool = list.length > 1 ? list.filter((p) => p !== last) : list;
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}

/** Как часто обычная похвала: примерно 1 из 3 верных (решение 12.3) */
const PRAISE_CHANCE = 1 / 3;

export type PraiseKind = 'fixed' | 'combo' | 'praise';

/**
 * Заголовок панели верного ответа по приоритету (решение 12). null — обычное «Верно!».
 * praisedLast — прошлый верный ответ уже хвалили обычной похвалой: два раза подряд не хвалим.
 */
export function pickPraise(
  ctx: {
    fixed: boolean;
    combo: number;
    praisedLast: boolean;
    last: string | null;
  },
  rand: () => number = Math.random
): { title: string; kind: PraiseKind } | null {
  if (ctx.fixed) return { title: FIXED_TITLE, kind: 'fixed' };
  if (isMilestone(ctx.combo)) {
    const label = comboLabel(ctx.combo);
    // На 3 — просто фраза про темп; с 5 — «5 подряд!» через раз с фразами серии
    const title =
      label && rand() < 0.5 && label !== ctx.last
        ? label
        : pickPhrase(COMBO_PRAISE, ctx.last, rand);
    return { title, kind: 'combo' };
  }
  if (ctx.praisedLast || rand() >= PRAISE_CHANCE) return null;
  return { title: pickPhrase(PRAISE, ctx.last, rand), kind: 'praise' };
}

/** Строка поддержки после ошибки; комбо было ≥ 5 — про серию (решение 15) */
export function pickSupport(
  ctx: { lostCombo: number; last: string | null },
  rand: () => number = Math.random
): string {
  if (ctx.lostCombo >= 5) return `Серия была ${ctx.lostCombo} — соберёшь снова`;
  return pickPhrase(SUPPORT, ctx.last, rand);
}

const STAGE_DONE: Record<SessionStage, string> = {
  cards: 'Карточки пройдены',
  pairs: 'Пары собраны',
  test: 'Тест пройден',
  listen: 'Этап «На слух» пройден',
  context: 'Этап «Слово в контексте» пройден',
  build: 'Этап «Собери слово» пройден',
};

/**
 * Итог этапа на экране «Этап N из M» (решение 19):
 * «Тест пройден» и «Без ошибок! · +12 опыта» / «8 из 10 с первого раза · +12 опыта».
 * Карточки — только опыт (самооценка, «с первой попытки» нет).
 */
export function stageRecap(ctx: {
  stage: SessionStage;
  firstTryCorrect: number;
  firstTryTotal: number;
  xp: number;
}): { title: string; line: string | null } {
  const parts: string[] = [];
  if (ctx.stage !== 'cards' && ctx.firstTryTotal > 0) {
    parts.push(
      ctx.firstTryCorrect >= ctx.firstTryTotal
        ? 'Без ошибок!'
        : `${ctx.firstTryCorrect} из ${ctx.firstTryTotal} с первого раза`
    );
  }
  if (ctx.xp > 0) parts.push(`+${ctx.xp} опыта`);
  return { title: STAGE_DONE[ctx.stage], line: parts.length ? parts.join(' · ') : null };
}
