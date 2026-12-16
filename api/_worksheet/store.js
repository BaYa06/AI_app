/**
 * Запись попыток теста в базу (plan/new/test_builder.md, Tests 7; ученик — Tests 18).
 * Правила — results.js, здесь только SQL.
 */
import { HOMEWORK_DIAMONDS } from '../_homework.js';
import { forcedEnd, scoreAttempt, submissionOutcome } from './results.js';

/**
 * Сдать попытку: баллы в worksheet_attempts, снимок в homework_results, алмазы — одной командой.
 * Уже сданная попытка не меняется (условие submitted_at IS NULL), повторная сдача ничего не делает.
 * Пересдача (попытка открыта заново, Tests 18): снимок — лучший балл, алмазы второй раз не даём.
 * @returns { submitted: boolean, score, late, diamonds }
 */
export async function recordSubmission(sql, hw, attempt, submittedAt) {
  const scored = scoreAttempt(hw.worksheet_snapshot, attempt);
  const { late, reward } = submissionOutcome(hw, attempt, submittedAt);
  const diamonds = reward ? HOMEWORK_DIAMONDS : 0;
  const at = submittedAt.toISOString();
  const rows = await sql`
    WITH upd AS (
      UPDATE worksheet_attempts
      SET submitted_at = ${at}::timestamptz, score = ${scored.score}, points = ${scored.points},
        max_points = ${scored.maxPoints}
      WHERE id = ${attempt.id}::uuid AND submitted_at IS NULL
      RETURNING user_id
    ),
    ins AS (
      INSERT INTO homework_results (homework_id, user_id, submitted_at, late, score, diamonds)
      SELECT ${hw.id}::uuid, upd.user_id, ${at}::timestamptz, ${late}, ${scored.score}, ${diamonds}
      FROM upd
      -- Пересдача (Tests 18): в оценке задания — лучший балл, алмазы только за первую сдачу
      ON CONFLICT (homework_id, user_id) DO UPDATE
        SET score = GREATEST(homework_results.score, EXCLUDED.score)
      RETURNING user_id, diamonds, (xmax = 0) AS first
    ),
    dia AS (
      UPDATE users u SET diamond = COALESCE(u.diamond, 0) + ins.diamonds
      FROM ins WHERE u.id = ins.user_id AND ins.first AND ins.diamonds > 0
      RETURNING u.id
    )
    SELECT user_id, diamonds, first FROM ins
  `;
  const first = rows[0]?.first !== false;
  return {
    submitted: rows.length > 0,
    score: scored.score,
    late,
    diamonds: rows.length > 0 && first ? (rows[0].diamonds ?? 0) : 0,
  };
}

/**
 * Попытки, время которых вышло (время на тест, урок кончился, учитель закрыл), сдаются
 * с тем, что сохранено. Зовётся из итогов учителя и (Tests 16–18) из запросов ученика —
 * отдельный cron не нужен: кто-нибудь да спросит.
 * @param hw — строка homework (id, due_at, settings, worksheet_snapshot)
 * @returns число сданных сейчас попыток
 */
export async function finalizeExpired(sql, hw, now = Date.now()) {
  const open = await sql`
    SELECT id, user_id, variant_id, answers, started_at, deadline_at, submitted_at, away_at
    FROM worksheet_attempts
    WHERE homework_id = ${hw.id}::uuid AND submitted_at IS NULL
  `;
  let done = 0;
  for (const attempt of open) {
    const end = forcedEnd(hw, attempt, now);
    if (end) {
      const res = await recordSubmission(sql, hw, attempt, end);
      if (res.submitted) {
        done++;
      }
    }
  }
  return done;
}

/**
 * Свои попытки ученика, время которых вышло, — сдать перед списком заданий (Tests 15).
 * Обычно открытых попыток 0–1, снимок теста читаем только для них.
 * @returns число сданных сейчас попыток
 */
export async function finalizeMine(sql, userId, now = Date.now()) {
  const open = await sql`
    SELECT a.id, a.user_id, a.variant_id, a.answers, a.started_at, a.deadline_at, a.submitted_at,
      a.away_at, h.id AS hw_id, h.due_at, h.settings, h.worksheet_snapshot
    FROM worksheet_attempts a
    JOIN homework h ON h.id = a.homework_id AND h.canceled_at IS NULL
    WHERE a.user_id = ${userId}::uuid AND a.submitted_at IS NULL
  `;
  let done = 0;
  for (const row of open) {
    const hw = {
      id: row.hw_id,
      due_at: row.due_at,
      settings: row.settings,
      worksheet_snapshot: row.worksheet_snapshot,
    };
    const end = forcedEnd(hw, row, now);
    if (end && (await recordSubmission(sql, hw, row, end)).submitted) {
      done++;
    }
  }
  return done;
}
