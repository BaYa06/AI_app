/**
 * Попытка ученика (plan/new/test_builder.md, этап 4). Чистые функции без базы:
 * когда кончается новая попытка, можно ли начать, какие ответы принять от телефона.
 */
import { findVariant, isGap, listGaps, listOrderItems, LIMITS, orderTiles } from './model.js';
import { issueStatus } from './settings.js';

/**
 * Конец новой попытки (deadline_at). Урок — общий конец (homework.due_at); задание со сроком —
 * начало + время на тест или null (без ограничения). Учитель закрыл — не позже закрытия.
 */
export function attemptDeadline(hw, startedAt) {
  const s = hw.settings || {};
  const ends = [];
  if (s.mode === 'live') {
    ends.push(new Date(hw.due_at).getTime());
  } else if (s.timeLimitMin) {
    ends.push(startedAt.getTime() + s.timeLimitMin * 60000);
  }
  if (s.closedAt) {
    ends.push(new Date(s.closedAt).getTime());
  }
  return ends.length ? new Date(Math.min(...ends)) : null;
}

/**
 * Можно ли начать новую попытку: null — да, иначе причина.
 * closed — урок кончился / учитель закрыл; canceled — выдача отменена.
 * Задание со сроком после срока начать можно (сдаст с опозданием, без алмазов).
 */
export function cannotStart(hw, now = Date.now()) {
  const status = issueStatus(hw, now);
  return status === 'closed' || status === 'canceled' ? status : null;
}

/**
 * Ответы от телефона → только известные пропуски варианта: «пишет» — строка ≤ LIMITS.answer
 * (в банке — ≤ LIMITS.bankAnswer; обрезаем), «выбор» — исходный номер варианта; пустое и чужое отбрасываем.
 * «Собери предложение» (Tests 30) — по id предложения { w, done }: слова только из плиток этого
 * предложения (каждая плитка — один раз), не больше мест; иначе ответ не принимаем.
 * @returns { answers, dropped } — dropped: сколько ключей не приняли
 */
export function cleanAnswers(snapshot, variantId, input) {
  const variant = findVariant(snapshot, variantId);
  const gaps = new Map(variant ? listGaps(variant).map(({ gap }) => [gap.gap, gap]) : []);
  // Ответ-фраза в банке (Tests 47) — до 150 знаков, «пишет» — до 60
  const bankGaps = new Set(
    variant
      ? listGaps(variant)
          .filter((g) => g.bank)
          .map(({ gap }) => gap.gap)
      : []
  );
  const orders = new Map(variant ? listOrderItems(variant).map(({ item }) => [item.id, item]) : []);
  const answers = {};
  let dropped = 0;
  for (const [key, value] of Object.entries(input && typeof input === 'object' ? input : {})) {
    const order = orders.get(key);
    if (order) {
      const clean = cleanOrder(order, value);
      if (clean === undefined) dropped++;
      else if (clean) answers[key] = clean;
      continue;
    }
    const gap = gaps.get(key);
    if (!gap || !isGap(gap)) {
      dropped++;
      continue;
    }
    if (gap.kind === 'choice') {
      const i = typeof value === 'number' ? value : Number.NaN;
      if (Number.isInteger(i) && i >= 0 && i < gap.options.length) {
        answers[key] = i;
      } else if (value !== null && value !== '') {
        dropped++;
      }
    } else if (typeof value === 'string') {
      const text = value.slice(0, bankGaps.has(key) ? LIMITS.bankAnswer : LIMITS.answer);
      if (text.trim() !== '') {
        answers[key] = text;
      }
    } else if (value !== null) {
      dropped++;
    }
  }
  return { answers, dropped };
}

/**
 * Ответ на сборку: { w, done } из плиток предложения; null — пусто (не храним);
 * undefined — чужие слова или лишние повторы (не принимаем).
 */
function cleanOrder(item, value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || !Array.isArray(value.w)) return undefined;
  const left = new Map();
  for (const t of orderTiles(item)) left.set(t, (left.get(t) || 0) + 1);
  const w = [];
  for (const x of value.w) {
    if (typeof x !== 'string' || !left.get(x)) return undefined;
    left.set(x, left.get(x) - 1);
    w.push(x);
  }
  if (w.length > (item.words || []).length) return undefined;
  if (!w.length) return null;
  return { w, done: value.done === true };
}

/** Выход из приложения короче этого не считается (как в экзамене: шторка, звонок отклонён) */
export const AWAY_GRACE_MS = 3000;

/**
 * Можно ли пройти ещё раз (Tests 18): учитель разрешил, тест сдан, и тест ещё идёт
 * (урок не кончился, срок задания не прошёл, не закрыт). null — можно, иначе причина.
 */
export function cannotRetake(hw, attempt, now = Date.now()) {
  if (!hw.settings?.retake) {
    return 'retake';
  }
  if (!attempt?.submitted_at) {
    return 'not_submitted';
  }
  return issueStatus(hw, now) === 'running' ? null : 'closed';
}

/**
 * Что ученик видит после сдачи (Tests 19, настройка учителя reveal):
 *   full — балл и разбор; score — только балл; none — ничего, пока тест идёт, после срока — всё.
 * @returns { score: boolean, review: boolean }
 */
export function resultVisibility(hw, now = Date.now()) {
  const reveal = hw.settings?.reveal ?? 'full';
  if (reveal === 'score') {
    return { score: true, review: false };
  }
  if (reveal === 'none' && issueStatus(hw, now) === 'running') {
    return { score: false, review: false };
  }
  return { score: true, review: true };
}
