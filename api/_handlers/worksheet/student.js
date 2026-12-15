/**
 * api/progress.js — тест с пропусками глазами ученика (plan/new/test_builder.md, этап 4).
 * Права: тест выдан ученику (курс, «всем / выбранным», не отменён) — myHomeworkSql.
 * Правила — api/_worksheet/* (attempt.js, results.js), здесь только SQL.
 *
 * POST worksheet-start { homeworkId } — начать или продолжить (Tests 16).
 */
import { HttpError, UUID_RE } from '../../_access.js';
import { myHomeworkSql } from '../homework/student.js';
import { findVariant, listGaps, studentView } from '../../_worksheet/model.js';
import { attemptDeadline, cannotStart } from '../../_worksheet/attempt.js';
import { forcedEnd } from '../../_worksheet/results.js';
import { pickVariant } from '../../_worksheet/settings.js';
import { recordSubmission } from '../../_worksheet/store.js';

const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v);

/** Тест, выданный мне; нет — 404 (чужой, отменён, не тест) */
async function myIssue(sql, me, homeworkId) {
  if (!isUuid(homeworkId)) {
    throw new HttpError(400, 'homeworkId required');
  }
  const rows = await sql`
    SELECT h.id, h.title, h.due_at, h.settings, h.worksheet_snapshot, h.canceled_at
    FROM homework h
    WHERE h.id = ${homeworkId}::uuid AND h.kind = 'worksheet'
      AND h.id IN (${myHomeworkSql(sql, me, { worksheets: true })})
  `;
  if (!rows[0]) {
    throw new HttpError(404, 'Not found');
  }
  return rows[0];
}

async function myAttempt(sql, me, homeworkId) {
  const rows = await sql`
    SELECT id, user_id, variant_id, option_seed, answers, started_at, deadline_at, submitted_at,
      score, away_count
    FROM worksheet_attempts
    WHERE homework_id = ${homeworkId}::uuid AND user_id = ${me}::uuid
  `;
  return rows[0] || null;
}

/** Время вышло, а попытка открыта — сдаём сохранённое (телефон мог молчать) */
async function settleIfExpired(sql, hw, attempt, now = Date.now()) {
  const end = attempt && forcedEnd(hw, attempt, now);
  if (!end) {
    return attempt;
  }
  await recordSubmission(sql, hw, attempt, end);
  return myAttempt(sql, attempt.user_id, hw.id);
}

/** Что отдаём телефону о попытке и тесте */
function attemptPayload(hw, attempt) {
  const s = hw.settings || {};
  const snapshot = hw.worksheet_snapshot;
  const submitted = !!attempt.submitted_at;
  const variant = findVariant(snapshot, attempt.variant_id);
  return {
    attempt: {
      variant: attempt.variant_id,
      startedAt: attempt.started_at,
      deadlineAt: attempt.deadline_at ?? null,
      submittedAt: attempt.submitted_at ?? null,
      answers: attempt.answers || {},
      awayCount: attempt.away_count ?? 0,
    },
    test: {
      title: hw.title,
      lang: snapshot?.lang ?? null,
      mode: s.mode === 'live' ? 'live' : 'homework',
      dueAt: hw.due_at,
      reveal: s.reveal ?? 'full',
      exitControl: !!s.exitControl,
      gaps: variant ? listGaps(variant).length : 0,
      // Сданному тесту вариант не нужен: результат и разбор — worksheet-result (Tests 19)
      view: submitted || !variant ? null : studentView(variant, attempt.option_seed),
    },
    serverNow: new Date().toISOString(),
  };
}

/**
 * Начать тест или вернуться в начатый (Tests 16). Новая попытка: вариант «поровну»
 * (pickVariant), своё зерно порядка A–D, deadline_at — attemptDeadline. Повторный вход —
 * та же попытка с сохранёнными ответами. Вариант для телефона — studentView, без ответов.
 * 409 closed — урок кончился / учитель закрыл, а попытки нет.
 */
export async function worksheetStart(sql, me, body) {
  const hw = await myIssue(sql, me, body?.homeworkId);
  let attempt = await settleIfExpired(sql, hw, await myAttempt(sql, me, hw.id));
  if (!attempt) {
    const why = cannotStart(hw);
    if (why) {
      throw new HttpError(409, why);
    }
    const variantIds = (hw.worksheet_snapshot?.variants || []).map((v) => v.id);
    const counts = Object.fromEntries(
      (
        await sql`
          SELECT variant_id, COUNT(*)::int AS n FROM worksheet_attempts
          WHERE homework_id = ${hw.id}::uuid GROUP BY variant_id
        `
      ).map((r) => [r.variant_id, r.n])
    );
    const seed = Math.floor(Math.random() * 2 ** 31);
    const variantId = pickVariant(hw.settings || {}, variantIds, counts, seed);
    const startedAt = new Date();
    const deadline = attemptDeadline(hw, startedAt);
    const inserted = await sql`
      INSERT INTO worksheet_attempts (homework_id, user_id, variant_id, option_seed, started_at,
        deadline_at)
      VALUES (${hw.id}::uuid, ${me}::uuid, ${variantId}, ${seed}, ${startedAt.toISOString()}::timestamptz,
        ${deadline ? deadline.toISOString() : null}::timestamptz)
      ON CONFLICT (homework_id, user_id) DO NOTHING
      RETURNING id, user_id, variant_id, option_seed, answers, started_at, deadline_at,
        submitted_at, score, away_count
    `;
    // Два нажатия сразу: вторая вставка ничего не сделала — берём первую попытку
    attempt = inserted[0] || (await myAttempt(sql, me, hw.id));
  }
  return attemptPayload(hw, attempt);
}

export const __test = { attemptPayload };
