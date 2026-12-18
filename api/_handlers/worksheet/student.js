/**
 * api/progress.js — тест с пропусками глазами ученика (plan/new/test_builder.md, этап 4).
 * Права: тест выдан ученику (курс, «всем / выбранным», не отменён) — myHomeworkSql.
 * Правила — api/_worksheet/* (attempt.js, results.js), здесь только SQL.
 *
 * POST worksheet-start { homeworkId, v? } — начать или продолжить (Tests 16). Тест с банком слов
 *   или сборкой — только приложению, приславшему v: 2 (Tests 31), иначе 426 update.
 * POST worksheet-save  { homeworkId, answers } — сохранить ответы целиком (Tests 17).
 * POST worksheet-submit { homeworkId, answers } — сдать (Tests 18).
 * POST worksheet-away / worksheet-back { homeworkId } — вышел из приложения / вернулся (Tests 18).
 * POST worksheet-retake { homeworkId } — пройти ещё раз, если учитель разрешил (Tests 18).
 * GET  worksheet-result ?homeworkId=&v= — результат и разбор по настройке учителя (Tests 19); 426
 *   update — как у start.
 */
import { HttpError, UUID_RE } from '../../_access.js';
import { myHomeworkSql } from '../homework/student.js';
import {
  findVariant,
  imageKeys,
  listUnits,
  requiredLevel,
  studentView,
} from '../../_worksheet/model.js';
import {
  AWAY_GRACE_MS,
  attemptDeadline,
  cannotRetake,
  cannotStart,
  cleanAnswers,
  resultVisibility,
} from '../../_worksheet/attempt.js';
import { endedByExit, forcedEnd, studentReview } from '../../_worksheet/results.js';
import { exitLocked, pickVariant } from '../../_worksheet/settings.js';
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

/**
 * Тест с банком слов или сборкой, а приложение их не умеет (не прислало v: 2) — 426 update:
 * старый экран теста упал бы на сборке. Список заданий такие тесты старым и не отдаёт (Tests 31).
 */
function requireApp(hw, v) {
  // Уровень приложения (общее правило 1): аудио — 4, банк и сборка — 2
  if (requiredLevel(hw.worksheet_snapshot) > Math.max(1, Number(v) || 1)) {
    throw new HttpError(426, 'update');
  }
}

async function myAttempt(sql, me, homeworkId) {
  const rows = await sql`
    SELECT id, user_id, variant_id, option_seed, answers, started_at, deadline_at, submitted_at,
      score, away_count, away_at, plays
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
/** v — уровень приложения: старому (v < 3) диалог отдаём обычными строками (Tests 47) */
function attemptPayload(hw, attempt, v) {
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
      // Сколько раз включали аудио задания: { exerciseId: n } (Tests 59)
      plays: attempt.plays || {},
      exitEnded: endedByExit(hw, attempt),
    },
    test: {
      title: hw.title,
      lang: snapshot?.lang ?? null,
      mode: s.mode === 'live' ? 'live' : 'homework',
      dueAt: hw.due_at,
      reveal: s.reveal ?? 'full',
      exitControl: !!s.exitControl,
      exitLock: exitLocked(hw),
      // Вопросов: пропуски и предложения-сборки (Tests 31)
      gaps: variant ? listUnits(variant).length : 0,
      // Сданному тесту вариант не нужен: результат и разбор — worksheet-result (Tests 19)
      view:
        submitted || !variant
          ? null
          : studentView(variant, attempt.option_seed, { v: Number(v) || 1 }),
    },
    serverNow: new Date().toISOString(),
  };
}

/**
 * Файлы теста до старта (Tests 58, общее правило 4): аудио всех вариантов, без ответов и без
 * попытки — время не идёт. Вариант известен только после старта, поэтому отдаём файлы всех
 * вариантов (обычно это один файл: копия варианта оставляет тот же ключ). Телефон качает их до
 * «Начать»; на уроке время общее и уже идёт — подготовка его не останавливает.
 */
export async function worksheetPrepare(sql, me, body) {
  const hw = await myIssue(sql, me, body?.homeworkId);
  requireApp(hw, body?.v);
  const files = new Map();
  for (const v of hw.worksheet_snapshot?.variants || []) {
    for (const ex of v.exercises || []) {
      if (ex.audio?.key && !files.has(ex.audio.key)) {
        files.set(ex.audio.key, { key: ex.audio.key, durationSec: ex.audio.durationSec });
      }
    }
  }
  // Адрес файлов R2: ключ + этот адрес = ссылка для скачивания (Tests 62)
  const baseUrl = (process.env.R2_PUBLIC_URL || '').replace(/\/+$/, '') || null;
  // Картинки вопросов всех вариантов (Tests 69) — тоже до таймера
  return { files: [...files.values()], images: imageKeys(hw.worksheet_snapshot), baseUrl };
}

/**
 * Прослушивание аудио задания (Tests 59): play с начала → +1. Счёт на сервере — перезапуск
 * приложения попыток не возвращает. Пауза и продолжение не считаются (телефон не зовёт).
 * 409 no_plays — прослушивания кончились; 403 live_only — аудио включает учитель на уроке.
 */
export async function worksheetPlay(sql, me, body) {
  const hw = await myIssue(sql, me, body?.homeworkId);
  requireApp(hw, body?.v);
  const attempt = await settleIfExpired(sql, hw, await myAttempt(sql, me, hw.id));
  if (!attempt) {
    throw new HttpError(409, 'no_attempt');
  }
  if (attempt.submitted_at) {
    throw new HttpError(409, 'submitted');
  }
  const exId = String(body?.exerciseId || '');
  const ex = findVariant(hw.worksheet_snapshot, attempt.variant_id)?.exercises?.find(
    (e) => e.id === exId
  );
  if (!ex?.audio) {
    throw new HttpError(404, 'no_audio');
  }
  if (ex.audio.liveOnly) {
    throw new HttpError(403, 'live_only');
  }
  const limit = Number.isInteger(ex.audio.plays) ? ex.audio.plays : null; // null — без ограничения
  const rows = await sql`
    UPDATE worksheet_attempts
    SET plays = jsonb_set(plays, ARRAY[${exId}::text],
      to_jsonb(COALESCE((plays->>${exId})::int, 0) + 1))
    WHERE id = ${attempt.id}::uuid AND submitted_at IS NULL
      AND (${limit}::int IS NULL OR COALESCE((plays->>${exId})::int, 0) < ${limit}::int)
    RETURNING (plays->>${exId})::int AS n
  `;
  if (!rows[0]) {
    throw new HttpError(409, 'no_plays');
  }
  const n = rows[0].n;
  return { played: n, left: limit === null ? null : Math.max(0, limit - n) };
}

/**
 * Скриншот теста или разбора (Tests 88): +1 к счётчику попытки — учитель видит «скриншот ×N».
 * Сданную попытку тоже считаем: разбор с ответами снимают уже после сдачи. Нет попытки — 409.
 */
export async function worksheetCapture(sql, me, body) {
  const hw = await myIssue(sql, me, body?.homeworkId);
  const rows = await sql`
    UPDATE worksheet_attempts SET captures = captures + 1
    WHERE homework_id = ${hw.id}::uuid AND user_id = ${me}::uuid
    RETURNING captures
  `;
  if (!rows[0]) {
    throw new HttpError(409, 'no_attempt');
  }
  return { captures: rows[0].captures };
}

/**
 * Начать тест или вернуться в начатый (Tests 16). Новая попытка: вариант «поровну»
 * (pickVariant), своё зерно порядка A–D, deadline_at — attemptDeadline. Повторный вход —
 * та же попытка с сохранёнными ответами. Вариант для телефона — studentView, без ответов.
 * 409 closed — урок кончился / учитель закрыл, а попытки нет.
 */
export async function worksheetStart(sql, me, body) {
  const hw = await myIssue(sql, me, body?.homeworkId);
  requireApp(hw, body?.v);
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
        submitted_at, score, away_count, away_at
    `;
    // Два нажатия сразу: вторая вставка ничего не сделала — берём первую попытку
    attempt = inserted[0] || (await myAttempt(sql, me, hw.id));
  }
  return attemptPayload(hw, attempt, body?.v);
}

/**
 * Сохранить ответы (Tests 17): телефон шлёт все ответы разом раз в 5 с и при уходе из приложения.
 * Принимаем только пропуски своего варианта (cleanAnswers). Время вышло — попытка уже сдана
 * сервером с тем, что было сохранено раньше: { submitted: true }, новые ответы не пишем.
 * 409 no_attempt — тест не начат.
 */
export async function worksheetSave(sql, me, body) {
  const hw = await myIssue(sql, me, body?.homeworkId);
  const attempt = await settleIfExpired(sql, hw, await myAttempt(sql, me, hw.id));
  if (!attempt) {
    throw new HttpError(409, 'no_attempt');
  }
  if (attempt.submitted_at) {
    return { submitted: true, savedAt: null };
  }
  const { answers, dropped } = cleanAnswers(
    hw.worksheet_snapshot,
    attempt.variant_id,
    body?.answers
  );
  const rows = await sql`
    UPDATE worksheet_attempts SET answers = ${JSON.stringify(answers)}::jsonb, saved_at = NOW()
    WHERE id = ${attempt.id}::uuid AND submitted_at IS NULL
    RETURNING saved_at
  `;
  // Сдана между двумя запросами (учитель закончил урок) — то же, что «время вышло»
  return rows[0]
    ? { submitted: false, savedAt: rows[0].saved_at, dropped }
    : { submitted: true, savedAt: null };
}

/** Что видно сразу после сдачи: балл — только если учитель не скрыл итоги до срока */
function submitPayload(hw, attempt, extra) {
  const reveal = hw.settings?.reveal ?? 'full';
  return {
    submitted: true,
    reveal,
    score: reveal === 'none' ? null : (attempt.score ?? extra.score ?? null),
    late: extra.late ?? false,
    diamonds: extra.diamonds ?? 0,
    retake: !cannotRetake(hw, { ...attempt, submitted_at: attempt.submitted_at || new Date() }),
  };
}

/**
 * Сдать (Tests 18): последние ответы телефона, баллы, снимок в homework_results, алмазы за сдачу
 * в срок (решение 12). Время вышло раньше — сервер уже сдал сохранённое, отвечаем тем же итогом.
 * 409 no_attempt — тест не начат.
 */
export async function worksheetSubmit(sql, me, body) {
  const hw = await myIssue(sql, me, body?.homeworkId);
  const attempt = await settleIfExpired(sql, hw, await myAttempt(sql, me, hw.id));
  if (!attempt) {
    throw new HttpError(409, 'no_attempt');
  }
  if (attempt.submitted_at) {
    return { ...submitPayload(hw, attempt, {}), already: true };
  }
  const { answers } = cleanAnswers(hw.worksheet_snapshot, attempt.variant_id, body?.answers);
  await sql`
    UPDATE worksheet_attempts SET answers = ${JSON.stringify(answers)}::jsonb, saved_at = NOW()
    WHERE id = ${attempt.id}::uuid AND submitted_at IS NULL
  `;
  const res = await recordSubmission(sql, hw, { ...attempt, answers }, new Date());
  if (!res.submitted) {
    // Учитель закончил урок между запросами — попытка уже сдана с сохранённым
    const done = await myAttempt(sql, me, hw.id);
    return { ...submitPayload(hw, done, {}), already: true };
  }
  return { ...submitPayload(hw, attempt, res), already: false };
}

/**
 * Вышел из приложения (Tests 18). Только если учитель включил контроль выхода и тест пишется.
 * away_at — учитель видит «вне приложения» сразу; счётчик растёт на «вернулся», если отсутствие
 * длилось дольше AWAY_GRACE_MS (не вернулся вовсе — away_at так и остаётся).
 */
export async function worksheetAway(sql, me, body) {
  const hw = await myIssue(sql, me, body?.homeworkId);
  if (!hw.settings?.exitControl) {
    return { ok: true, tracked: false };
  }
  await sql`
    UPDATE worksheet_attempts SET away_at = NOW()
    WHERE homework_id = ${hw.id}::uuid AND user_id = ${me}::uuid
      AND submitted_at IS NULL AND away_at IS NULL
  `;
  return { ok: true, tracked: true };
}

export async function worksheetBack(sql, me, body) {
  const hw = await myIssue(sql, me, body?.homeworkId);
  const locked = exitLocked(hw);
  if (locked) {
    // «Выход завершает тест» (Tests 28): не было дольше 3 с — сдаём сохранённое, отметку ухода
    // оставляем (по ней учитель и ученик видят «тест завершён: вышел из приложения»)
    const attempt = await myAttempt(sql, me, hw.id);
    const before = attempt?.submitted_at;
    const after = await settleIfExpired(sql, hw, attempt);
    if (after && !before && after.submitted_at && after.away_at) {
      const rows = await sql`
        UPDATE worksheet_attempts SET away_count = away_count + 1
        WHERE id = ${after.id}::uuid
        RETURNING away_count
      `;
      return { ok: true, ended: true, awayCount: rows[0]?.away_count ?? null };
    }
    if (after?.submitted_at) {
      return { ok: true, ended: endedByExit(hw, after), awayCount: after.away_count ?? null };
    }
  }
  const rows = await sql`
    UPDATE worksheet_attempts
    SET away_count = away_count +
        CASE WHEN NOW() - away_at >= ${AWAY_GRACE_MS} * INTERVAL '1 millisecond' THEN 1 ELSE 0 END,
      away_at = NULL
    WHERE homework_id = ${hw.id}::uuid AND user_id = ${me}::uuid AND away_at IS NOT NULL
      AND (${!locked} OR submitted_at IS NULL)
    RETURNING away_count
  `;
  return { ok: true, ended: false, awayCount: rows[0]?.away_count ?? null };
}

/**
 * Пройти ещё раз (Tests 18): та же строка попытки открывается заново — новые ответы, свой порядок
 * A–D, новое время; вариант тот же. Учитель видит последнюю попытку, в оценке задания — лучший
 * балл (recordSubmission), алмазы второй раз не даём. 409: retake — учитель не разрешил,
 * not_submitted — тест ещё не сдан, closed — тест уже закончился.
 */
export async function worksheetRetake(sql, me, body) {
  const hw = await myIssue(sql, me, body?.homeworkId);
  const attempt = await settleIfExpired(sql, hw, await myAttempt(sql, me, hw.id));
  const why = cannotRetake(hw, attempt);
  if (why) {
    throw new HttpError(409, why);
  }
  const startedAt = new Date();
  const deadline = attemptDeadline(hw, startedAt);
  const seed = Math.floor(Math.random() * 2 ** 31);
  const rows = await sql`
    UPDATE worksheet_attempts
    SET answers = '{}'::jsonb, option_seed = ${seed}, started_at = ${startedAt.toISOString()}::timestamptz,
      deadline_at = ${deadline ? deadline.toISOString() : null}::timestamptz, saved_at = NULL,
      submitted_at = NULL, score = NULL, points = NULL, max_points = NULL, away_at = NULL,
      plays = '{}'::jsonb, review_seen_at = NULL
    WHERE id = ${attempt.id}::uuid AND submitted_at IS NOT NULL
    RETURNING id, user_id, variant_id, option_seed, answers, started_at, deadline_at,
      submitted_at, score, away_count, away_at
  `;
  return attemptPayload(hw, rows[0] || (await myAttempt(sql, me, hw.id)), body?.v);
}

/**
 * Результат сданного теста (Tests 19). По настройке учителя (resultVisibility): балл и разбор /
 * только балл / «итоги после срока» (hidden, showAt — срок). Разбор — упражнения и предложения
 * как в тесте, в каждом пропуске ответ ученика, верный ответ и вердикт. 409 not_submitted.
 */
export async function worksheetResult(sql, me, query) {
  const hw = await myIssue(sql, me, query?.homeworkId);
  requireApp(hw, query?.v);
  const attempt = await settleIfExpired(sql, hw, await myAttempt(sql, me, hw.id));
  if (!attempt?.submitted_at) {
    throw new HttpError(409, 'not_submitted');
  }
  const [mine] = await sql`
    SELECT late, diamonds, score FROM homework_results
    WHERE homework_id = ${hw.id}::uuid AND user_id = ${me}::uuid
  `;
  const show = resultVisibility(hw);
  // Разбор с ответами — один раз, сразу после сдачи (Tests 89). «Показать после срока» (none):
  // после срока только балл — разбора сразу после сдачи не было, позже его не даём.
  const reviewAllowed = show.review && (hw.settings?.reveal ?? 'full') !== 'none';
  const full = reviewAllowed
    ? studentReview(hw.worksheet_snapshot, attempt, { v: Number(query?.v) || 1 })
    : null;
  const firstView = full ? await markReviewSeen(sql, attempt.id) : false;
  const review = firstView ? full : null;
  return {
    title: hw.title,
    lang: hw.worksheet_snapshot?.lang ?? null,
    submittedAt: attempt.submitted_at,
    hidden: !show.score,
    showAt: show.score ? null : hw.due_at,
    score: show.score ? attempt.score : null,
    /** Лучший балл в оценке задания (после пересдачи может быть выше последнего) */
    bestScore: show.score ? (mine?.score ?? attempt.score) : null,
    points: full?.points ?? null,
    maxPoints: full?.maxPoints ?? null,
    late: !!mine?.late,
    diamonds: mine?.diamonds ?? 0,
    retake: !cannotRetake(hw, attempt),
    exitEnded: endedByExit(hw, attempt),
    review: review ? { exercises: review.exercises } : null,
    /** Разбор уже показывали (Tests 89): приложение пишет «разбор показывается один раз» */
    reviewSeen: !!full && !firstView,
    /** Адрес R2 для картинок в разборе (Tests 71) */
    mediaBaseUrl: review ? (process.env.R2_PUBLIC_URL || '').replace(/\/+$/, '') || null : null,
  };
}

/** Первая выдача разбора ставит отметку; вторая (или одновременная) — уже нет. true — первая */
async function markReviewSeen(sql, attemptId) {
  const rows = await sql`
    UPDATE worksheet_attempts SET review_seen_at = NOW()
    WHERE id = ${attemptId}::uuid AND review_seen_at IS NULL
    RETURNING id
  `;
  return rows.length > 0;
}

export const __test = { attemptPayload };
