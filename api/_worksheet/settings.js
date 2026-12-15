/**
 * Выдача теста: настройки и статус (plan/new/test_builder.md, Tests 4–5, решения 16–17).
 * Чистые функции без базы.
 *
 * homework.settings для kind = 'worksheet':
 *   { mode: 'homework' | 'live', timeLimitMin: number | null, variants: 'random' | 'A'…,
 *     reveal: 'full' | 'score' | 'none', retake: boolean, exitControl: boolean,
 *     closedAt: ISO | null }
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
