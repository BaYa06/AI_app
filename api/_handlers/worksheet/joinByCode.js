/**
 * Вход в тест на уроке по коду (plan/new/test_builder.md, этап 16, Tests 81). Вызывается из
 * test?action=join, только если экзамена с таким кодом нет — вход в экзамен не меняется.
 * Грузится лениво (await import): экзамену модель теста не нужна.
 */
import { requiredLevel } from '../../_worksheet/model.js';

/**
 * @param {number|undefined} worksheets — уровень тестов приложения (как ?worksheets= у списка
 *   заданий); старые версии его в join не шлют — им «Обнови приложение» (426)
 * @returns {{ status: number, body: object } | null} null — урока с таким кодом нет
 */
export async function joinWorksheetByCode(sql, userId, code, worksheets) {
  const rows = await sql`
    SELECT h.id, h.title, h.course_id, h.assign_all, h.worksheet_snapshot
    FROM homework h
    WHERE h.live_code = ${code} AND h.kind = 'worksheet' AND h.canceled_at IS NULL
      AND (h.settings->>'closedAt') IS NULL AND h.due_at > NOW()
    LIMIT 1
  `;
  const hw = rows[0];
  if (!hw) return null;

  const level = Number(worksheets) || 0;
  if (level < requiredLevel(hw.worksheet_snapshot) || level < 1) {
    // «update the app» — старые версии (до 2.8.5) узнают эти слова и пишут «обнови приложение»
    return {
      status: 426,
      body: { error: 'Please update the app', reason: 'update', kind: 'worksheet' },
    };
  }

  const allowed = await sql`
    SELECT 1 FROM course_members cm
    WHERE cm.course_id = ${hw.course_id}::uuid AND cm.user_id = ${userId}::uuid
      AND cm.role = 'student'
      AND (${hw.assign_all} OR EXISTS (
        SELECT 1 FROM homework_assignees ha
        WHERE ha.homework_id = ${hw.id}::uuid AND ha.user_id = ${userId}::uuid
      ))
  `;
  if (!allowed.length) {
    return {
      status: 403,
      body: { error: 'Not assigned', reason: 'not_assigned', kind: 'worksheet' },
    };
  }

  const attempt = await sql`
    SELECT submitted_at FROM worksheet_attempts
    WHERE homework_id = ${hw.id}::uuid AND user_id = ${userId}::uuid
  `;
  return {
    status: 200,
    body: {
      kind: 'worksheet',
      homeworkId: hw.id,
      title: hw.title,
      submitted: !!attempt[0]?.submitted_at,
    },
  };
}
