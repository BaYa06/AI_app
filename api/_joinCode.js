/**
 * Код из 4 цифр для входа (plan/new/test_builder.md, Tests 80): у экзамена (test_sessions.code)
 * и у теста на уроке (homework.live_code) — из одного набора, чтобы ученику хватало одного поля
 * на вкладке «Тест». Занятый код — у экзамена в ожидании или идущего и у урока-теста, который
 * ещё идёт. Файл начинается с "_", поэтому Vercel не публикует его как роут.
 */

/** Урок-тест с этим кодом идёт: выдача «На уроке», не отменена, не завершена, время не вышло */
export function liveCodeTakenSql(sql, code) {
  return sql`
    SELECT id FROM homework
    WHERE live_code = ${code} AND canceled_at IS NULL
      AND (settings->>'closedAt') IS NULL AND due_at > NOW()
  `;
}

export async function generateUniqueCode(sql) {
  for (let i = 0; i < 20; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    const exams = await sql`
      SELECT id FROM test_sessions
      WHERE code = ${code} AND status IN ('waiting', 'active')
    `;
    if (exams.length) continue;
    const lessons = await liveCodeTakenSql(sql, code);
    if (lessons.length === 0) return code;
  }
  throw new Error('Could not generate unique code');
}
