/**
 * Выдача теста: настройки и статус (plan/new/test_builder.md, Tests 4–5, решения 16–17).
 * Чистые функции без базы.
 *
 * homework.settings для kind = 'worksheet':
 *   { mode: 'homework' | 'live', timeLimitMin: number | null, variants: 'random' | 'A'…,
 *     reveal: 'full' | 'score' | 'none', retake: boolean, exitControl: boolean,
 *     exitLock: boolean, closedAt: ISO | null }
 * exitLock (Tests 28) — «выход завершает тест», только на уроке и вместе с exitControl.
 * «Задание со сроком» (homework): срок — homework.due_at, время на тест по желанию.
 * «На уроке» (live): время обязательно, общий конец — homework.due_at = выдача + время.
 */

/**
 * Статус выданного теста.
 *   running — идёт (урок ещё не кончился / срок задания не прошёл);
 *   overdue — срок задания прошёл, но тест не закрыт: опоздавшие ещё могут сдать (без алмазов);
 *   closed — учитель закрыл или урок кончился; canceled — учитель отменил.
 * @param hw — { due_at, canceled_at, settings }
 */
export function issueStatus(hw, now = Date.now()) {
  if (hw.canceled_at) {
    return 'canceled';
  }
  const settings = hw.settings || {};
  if (settings.closedAt) {
    return 'closed';
  }
  const dueOver = new Date(hw.due_at).getTime() <= now;
  if (settings.mode === 'live') {
    return dueOver ? 'closed' : 'running';
  }
  return dueOver ? 'overdue' : 'running';
}

/**
 * «Выход завершает тест» (Tests 28): на уроке, контроль выхода включён и учитель включил замок.
 * Ушёл из приложения дольше AWAY_GRACE_MS — попытка сдаётся с сохранёнными ответами (forcedEnd).
 */
export function exitLocked(hw) {
  const s = hw?.settings || {};
  return s.mode === 'live' && !!s.exitControl && !!s.exitLock;
}

/** Кнопки времени в вебе (Tests 12); своё число — от MIN до MAX минут */
export const TIME_PRESETS = [5, 10, 15, 20, 30, 45, 60];
export const TIME_LIMIT_MIN = 1;
export const TIME_LIMIT_MAX = 180;
/** Срок задания — как у обычных заданий: в будущем, не дальше 180 дней */
const MAX_DUE_DAYS = 180;

const MODES = ['homework', 'live'];
const REVEALS = ['full', 'score', 'none'];

/**
 * Настройки выдачи из запроса учителя.
 * @param body — { mode, dueAt?, timeLimitMin?, variants?, reveal?, retake?, exitControl?, exitLock? }
 * @param variantIds — буквы вариантов теста (['A', 'B'])
 * @returns { error: поле } или { settings, dueAt: Date }
 *   live: dueAt = now + время (общий конец урока); homework: dueAt из запроса.
 */
export function parseAssign(body, variantIds, now = Date.now()) {
  const b = body || {};
  const mode = b.mode ?? 'homework';
  if (!MODES.includes(mode)) {
    return { error: 'mode' };
  }

  const timeLimitMin = b.timeLimitMin ?? null;
  if (timeLimitMin !== null) {
    if (
      !Number.isInteger(timeLimitMin) ||
      timeLimitMin < TIME_LIMIT_MIN ||
      timeLimitMin > TIME_LIMIT_MAX
    ) {
      return { error: 'timeLimitMin' };
    }
  }
  if (mode === 'live' && timeLimitMin === null) {
    return { error: 'timeLimitMin' };
  }

  let dueAt;
  if (mode === 'live') {
    dueAt = new Date(now + timeLimitMin * 60000);
  } else {
    const due = Date.parse(b.dueAt);
    if (!Number.isFinite(due) || due <= now || due > now + MAX_DUE_DAYS * 86400000) {
      return { error: 'dueAt' };
    }
    dueAt = new Date(due);
  }

  const variants = b.variants ?? 'random';
  if (variants !== 'random' && !variantIds.includes(variants)) {
    return { error: 'variants' };
  }
  const reveal = b.reveal ?? 'full';
  if (!REVEALS.includes(reveal)) {
    return { error: 'reveal' };
  }
  for (const key of ['retake', 'exitControl', 'exitLock']) {
    if (b[key] !== undefined && typeof b[key] !== 'boolean') {
      return { error: key };
    }
  }

  return {
    dueAt,
    settings: {
      mode,
      timeLimitMin,
      variants: variantIds.length === 1 ? variantIds[0] : variants,
      reveal,
      retake: b.retake ?? false,
      exitControl: b.exitControl ?? true,
      // Без контроля выхода замка нет; у задания со сроком — тоже (ученик дома, не на уроке)
      exitLock: mode === 'live' && (b.exitControl ?? true) && (b.exitLock ?? false),
      closedAt: null,
    },
  };
}

/**
 * Вариант для нового ученика. 'random' — поровну: тот, у которого меньше попыток
 * (при равенстве — по зерну ученика), иначе выбранный учителем.
 * @param counts — { A: 3, B: 2 } попыток по вариантам
 */
export function pickVariant(settings, variantIds, counts, seed) {
  if (settings.variants !== 'random') {
    return settings.variants;
  }
  const min = Math.min(...variantIds.map((id) => counts[id] || 0));
  const least = variantIds.filter((id) => (counts[id] || 0) === min);
  return least[Math.abs(seed) % least.length];
}
