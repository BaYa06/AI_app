/**
 * api/test.js — живой тест — сторона учителя: создать, начать, монитор, завершить, результаты, история, восстановить (Clean 10 — перенесено без изменений).
 */
import { broadcast, broadcastTestFinished, AWAY_GRACE_SEC, sessionCardStats } from './_shared.js';
import { courseSetIdsSql } from '../../_course.js';
import { finishExpired } from './exam.js';
import { logExamEvent } from '../../_exam/events.js';
import { closeIdleLobbies } from './lobby.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Больше слов в одном тесте не бывает (защита от случайно огромного списка) */
export const TEST_MAX_CARDS = 200;

/**
 * Список слов теста (plan/done/teacher_cabinet.md, Teacher 34): массив uuid без повторов.
 * undefined / пустой — обычный тест по набору (null); кривой — 'invalid'.
 */
export function parseTestCardIds(value) {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) return 'invalid';
  if (value.length === 0) return null;
  if (value.length > TEST_MAX_CARDS) return 'invalid';
  if (!value.every((id) => typeof id === 'string' && UUID_RE.test(id))) return 'invalid';
  return [...new Set(value)];
}

/** Набор, в котором больше всего слов списка: старый клиент видит его в истории и итогах */
export function mainSetId(rows) {
  const counts = new Map();
  for (const r of rows) counts.set(r.set_id, (counts.get(r.set_id) || 0) + 1);
  let best = null;
  for (const [setId, n] of counts) if (!best || n > best[1]) best = [setId, n];
  return best ? best[0] : null;
}

/** Генерация уникального 4-значного кода */
export async function generateUniqueCode(sql) {
  for (let i = 0; i < 20; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    const existing = await sql`
      SELECT id FROM test_sessions
      WHERE code = ${code} AND status IN ('waiting', 'active')
    `;
    if (existing.length === 0) return code;
  }
  throw new Error('Could not generate unique code');
}

/**
 * Автоматически завершить сессию, которая "зависла" в active дольше расчётного времени —
 * например, если приложение учителя закрылось и finishTest никогда не был вызван. Ленивая
 * проверка при любом обращении к сессии (monitor), без отдельного cron. См. план, пункт 41.
 */
export const AUTO_FINISH_MARGIN_SEC = 120;

export const NO_TIME_LIMIT_SEC_PER_QUESTION = 60; // консервативная оценка для тестов без лимита времени

export async function autoFinishIfStale(sql, sessionId, session) {
  if (session.status !== 'active' || !session.started_at) return session;
  // У экзамена движка 2 общий срок (duration_sec) — его завершает finishExpired из exam.js
  if (session.engine === 2) return session;

  const perQuestion =
    session.time_per_question > 0 ? session.time_per_question : NO_TIME_LIMIT_SEC_PER_QUESTION;
  const maxDurationSec = perQuestion * session.question_count + AUTO_FINISH_MARGIN_SEC;
  const elapsedSec = (Date.now() - new Date(session.started_at).getTime()) / 1000;
  if (elapsedSec <= maxDurationSec) return session;

  await sql`
    UPDATE test_participants
    SET finished_at = NOW(),
        score = CASE
          WHEN question_order IS NOT NULL AND jsonb_array_length(question_order) > 0
          THEN ROUND((correct_count::numeric / jsonb_array_length(question_order)) * 100)
          ELSE 0
        END
    WHERE session_id = ${sessionId}::uuid AND finished_at IS NULL
  `;
  const updated = await sql`
    UPDATE test_sessions
    SET status = 'finished', finished_at = NOW()
    WHERE id = ${sessionId}::uuid AND status = 'active'
    RETURNING status, started_at, time_per_question, question_count, teacher_id
  `;
  if (updated.length > 0) {
    await broadcastTestFinished(sessionId);
    return updated[0];
  }
  return session;
}

/**
 * POST ?action=create
 * Body: { setId, courseId, testMode, questionCount, timePerQuestion, exitControl?, cardIds?, purpose? }
 * exitControl — контроль выхода из приложения (plan/done/exam_lockdown.md). Необязательный: старые
 * версии приложения учителя его не шлют, и их тесты работают как раньше.
 * cardIds — тест по списку слов курса вместо набора (Teacher 34); setId тогда не нужен.
 * purpose = 'warmup' — разминка: в истории с пометкой, в оценки не идёт.
 */
export async function createTest(req, res, sql, userId) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { courseId, testMode, timePerQuestion, exitControl } = req.body;
  let { setId, questionCount } = req.body;
  const cardIds = parseTestCardIds(req.body.cardIds);
  if (cardIds === 'invalid') return res.status(400).json({ error: 'cardIds is invalid' });
  const purpose = req.body.purpose === 'warmup' ? 'warmup' : null;
  if (!courseId || (!cardIds && (!setId || !questionCount))) {
    return res.status(400).json({ error: 'setId, courseId, questionCount are required' });
  }

  // Проверить что вызывающий — владелец курса
  const course = await sql`
    SELECT id FROM courses
    WHERE id = ${courseId}::uuid AND user_id = ${userId}::uuid
  `;
  if (course.length === 0) {
    return res.status(403).json({ error: 'Access denied: not course owner' });
  }

  if (cardIds) {
    // Слова — только из наборов этого курса (свои и юниты учебников)
    const owned = await sql`
      SELECT id, set_id FROM cards
      WHERE id = ANY(${cardIds}::uuid[]) AND set_id IN (${courseSetIdsSql(sql, courseId)})
    `;
    if (owned.length !== cardIds.length) {
      return res.status(400).json({ error: 'cardIds must belong to the course' });
    }
    setId = mainSetId(owned);
    const wanted = parseInt(questionCount, 10);
    questionCount = wanted > 0 ? Math.min(wanted, cardIds.length) : cardIds.length;
  }

  const code = await generateUniqueCode(sql);

  const result = await sql`
    INSERT INTO test_sessions (teacher_id, set_id, course_id, code, test_mode, question_count, time_per_question, exit_control, card_ids, purpose)
    VALUES (${userId}::uuid, ${setId}::uuid, ${courseId}::uuid, ${code}, ${testMode || 'multiple'}, ${questionCount}, ${timePerQuestion || 0}, ${exitControl === true}, ${cardIds}::uuid[], ${purpose})
    RETURNING id
  `;

  return res.status(201).json({
    sessionId: result[0].id,
    code,
    exitControl: exitControl === true,
    questionCount,
    purpose,
  });
}

/**
 * POST ?action=start
 * Body: { sessionId }
 */
export async function startTest(req, res, sql, userId) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { sessionId } = req.body;
  if (!sessionId) {
    return res.status(400).json({ error: 'sessionId is required' });
  }

  // Проверить владельца
  const session = await sql`
    SELECT id FROM test_sessions
    WHERE id = ${sessionId}::uuid AND teacher_id = ${userId}::uuid AND status = 'waiting'
  `;
  if (session.length === 0) {
    return res.status(403).json({ error: 'Not authorized or test already started' });
  }

  const now = new Date().toISOString();
  await sql`
    UPDATE test_sessions
    SET status = 'active', started_at = ${now}
    WHERE id = ${sessionId}::uuid
  `;

  await broadcast(sessionId, 'test_started', { startedAt: now });

  return res.status(200).json({ ok: true, startedAt: now });
}

/**
 * GET ?action=monitor&sessionId=...
 */
export async function monitorTest(req, res, sql, userId) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const { sessionId } = req.query;
  if (!sessionId) {
    return res.status(400).json({ error: 'sessionId is required' });
  }

  // Лобби, в которое 10 минут никто не зашёл, закрывается само (lobby.js): экзамен → черновик,
  // быстрый тест удаляется (тогда ниже — 404)
  await closeIdleLobbies(sql, { sessionId });

  const session = await sql`
    SELECT status, started_at, time_per_question, question_count, teacher_id, exit_control,
           card_ids, purpose, engine, duration_sec, paused_at, paused_total_sec
    FROM test_sessions
    WHERE id = ${sessionId}::uuid
  `;
  if (session.length === 0) {
    return res.status(404).json({ error: 'Session not found' });
  }
  const isTeacher = session[0].teacher_id === userId;
  // autoFinishIfStale ниже может заменить строку сессии — список слов запоминаем сразу
  const { card_ids: cardIds, purpose } = session[0];
  const exitControl = session[0].exit_control;

  // Разрешено учителю — владельцу сессии, либо ученику, который уже подключился к ней
  // (раньше monitor был доступен вообще без проверки личности, см. план, пункт 39).
  if (session[0].teacher_id !== userId) {
    const membership = await sql`
      SELECT id FROM test_participants WHERE session_id = ${sessionId}::uuid AND user_id = ${userId}::uuid
    `;
    if (membership.length === 0) {
      return res.status(403).json({ error: 'Not authorized for this session' });
    }
  }

  session[0] = await autoFinishIfStale(sql, sessionId, session[0]);
  const engine = session[0].engine || 1;
  if (engine === 2) {
    await finishExpired(sql, sessionId);
    const [s2] = await sql`SELECT status FROM test_sessions WHERE id = ${sessionId}::uuid`;
    session[0] = { ...session[0], status: s2.status };
  }

  // Контроль выхода: ученик ушёл в фон и не возвращается — закрыть попытку по истечении льготы,
  // не дожидаясь его `back`, чтобы учитель сразу видел «Вышел» и мог разрешить продолжить.
  // Без broadcast: учитель получает это этим же ответом (опрос раз в 4 с).
  if (exitControl && session[0].status === 'active') {
    await sql`
      UPDATE test_participants
      SET finished_at = NOW(),
          left_reason = 'background',
          away_at = NULL,
          score = CASE
            WHEN question_order IS NOT NULL AND jsonb_array_length(question_order) > 0
            THEN ROUND((correct_count::numeric / jsonb_array_length(question_order)) * 100)
            ELSE 0
          END
      WHERE session_id = ${sessionId}::uuid AND finished_at IS NULL
        AND away_at IS NOT NULL AND away_at < NOW() - make_interval(secs => ${AWAY_GRACE_SEC})
    `;
  }

  // Аватарка (plan/new/avatar.md, Avatar 4) — только учителю: monitor открывают и ученики в ожидании
  const participants = await sql`
    SELECT tp.user_id, tp.display_name, tp.answer_count, tp.question_order,
           tp.finished_at IS NOT NULL AS done, tp.left_reason, tp.away_count,
           tp.away_at IS NOT NULL AS away, tp.client_exit_control,
           CASE WHEN ${isTeacher}::boolean THEN u.avatar_key END AS avatar_key
    FROM test_participants tp
    LEFT JOIN users u ON u.id = tp.user_id
    WHERE tp.session_id = ${sessionId}::uuid
    ORDER BY tp.joined_at ASC
  `;

  // Блок «Слова» в мониторе (Teacher 40): только учителю и только у теста по списку слов —
  // обычный тест лишним запросом на каждый опрос не нагружаем.
  const byCard =
    isTeacher && Array.isArray(cardIds) && cardIds.length > 0
      ? await sessionCardStats(sql, sessionId, cardIds)
      : undefined;

  return res.status(200).json({
    status: session[0].status,
    startedAt: session[0].started_at,
    timePerQuestion: session[0].time_per_question,
    questionCount: session[0].question_count,
    exitControl,
    ...(isTeacher ? { purpose: purpose || null } : {}),
    // Экзамен движка 2: общий срок вместо времени на вопрос (plan/new/live_exam.md)
    ...(engine === 2
      ? {
          engine,
          durationSec: session[0].duration_sec,
          paused: Boolean(session[0].paused_at),
          pausedAt: session[0].paused_at || null,
          pausedTotalSec: session[0].paused_total_sec || 0,
          serverNow: new Date().toISOString(),
        }
      : {}),
    ...(byCard ? { byCard } : {}),
    participants: participants.map((p) => {
      const initials = (p.display_name || 'S')
        .split(' ')
        .map((w) => w[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);
      return {
        userId: p.user_id,
        name: p.display_name,
        initials,
        initial: (p.display_name || '?')[0].toUpperCase(),
        answered: p.answer_count,
        total: p.question_order?.length || 0,
        done: p.done,
        // Контроль выхода (plan/done/exam_lockdown.md) — только учителю: monitor доступен и
        // ученикам, а кто выходил из приложения, одноклассникам видеть незачем.
        ...(isTeacher
          ? {
              leftReason: p.left_reason || null,
              awayCount: p.away_count || 0,
              away: p.away,
              clientExitControl: p.client_exit_control,
              avatarKey: p.avatar_key || null,
            }
          : {}),
      };
    }),
  });
}

/**
 * POST ?action=finish
 * Body: { sessionId }
 */
export async function finishTest(req, res, sql, userId) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { sessionId } = req.body;
  if (!sessionId) {
    return res.status(400).json({ error: 'sessionId is required' });
  }

  // Проверить владельца
  const session = await sql`
    SELECT id, status FROM test_sessions
    WHERE id = ${sessionId}::uuid AND teacher_id = ${userId}::uuid
  `;
  if (session.length === 0) {
    return res.status(403).json({ error: 'Not authorized' });
  }
  // Сессия уже могла автоматически завершиться как "зависшая" при следующем monitor-опросе
  // (см. план, пункт 41) — не считаем это ошибкой, раз результат (тест завершён) уже достигнут.
  if (session[0].status === 'finished') {
    return res.status(200).json({ ok: true });
  }
  if (session[0].status !== 'active') {
    return res.status(403).json({ error: 'Test not active' });
  }

  // Пометить незавершивших
  await sql`
    UPDATE test_participants
    SET finished_at = NOW(),
        score = CASE
          WHEN question_order IS NOT NULL AND jsonb_array_length(question_order) > 0
          THEN ROUND((correct_count::numeric / jsonb_array_length(question_order)) * 100)
          ELSE 0
        END
    WHERE session_id = ${sessionId}::uuid AND finished_at IS NULL
  `;

  // Завершить сессию
  await sql`
    UPDATE test_sessions
    SET status = 'finished', finished_at = NOW()
    WHERE id = ${sessionId}::uuid
  `;

  await broadcastTestFinished(sessionId);

  return res.status(200).json({ ok: true });
}

/**
 * GET ?action=results&sessionId=...
 */
export async function getResults(req, res, sql, userId) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const { sessionId } = req.query;
  if (!sessionId) {
    return res.status(400).json({ error: 'sessionId is required' });
  }

  // Данные сессии
  const session = await sql`
    SELECT ts.question_count, ts.created_at, ts.teacher_id,
           ts.course_id, ts.card_ids, ts.purpose, ts.started_at, ts.finished_at,
           cs.title AS set_title
    FROM test_sessions ts
    JOIN card_sets cs ON cs.id = ts.set_id
    WHERE ts.id = ${sessionId}::uuid
  `;
  if (session.length === 0) {
    return res.status(404).json({ error: 'Session not found' });
  }
  // Только учитель — владелец сессии (раньше результаты были доступны вообще без проверки
  // личности запрашивающего, см. план, пункт 39).
  if (session[0].teacher_id !== userId) {
    return res.status(403).json({ error: 'Not authorized for this session' });
  }

  // Участники отсортированы по score
  const participants = await sql`
    SELECT tp.user_id, tp.display_name, tp.score, tp.correct_count, tp.question_order,
           tp.finished_at IS NOT NULL AS finished, tp.left_reason, tp.away_count,
           tp.client_exit_control, u.avatar_key
    FROM test_participants tp
    LEFT JOIN users u ON u.id = tp.user_id
    WHERE tp.session_id = ${sessionId}::uuid
    ORDER BY tp.score DESC, tp.correct_count DESC
  `;

  // Средний score
  const avgScore =
    participants.length > 0
      ? Math.round(participants.reduce((sum, p) => sum + (p.score || 0), 0) / participants.length)
      : 0;

  // Самые сложные карточки
  const hardestCards = await sql`
    SELECT c.front AS word, c.back AS hint,
           COUNT(*) FILTER (WHERE NOT ta.is_correct) AS missed,
           COUNT(*) AS total
    FROM test_answers ta
    JOIN test_participants tp ON tp.id = ta.participant_id
    JOIN cards c ON c.id = ta.card_id
    WHERE tp.session_id = ${sessionId}::uuid
    GROUP BY c.id, c.front, c.back
    HAVING COUNT(*) FILTER (WHERE NOT ta.is_correct) > 0
    ORDER BY COUNT(*) FILTER (WHERE NOT ta.is_correct) DESC
    LIMIT 5
  `;

  // Итоги по словам и кто не подключился (Teacher 35) — новые поля, старые не меняются
  const byCard = await sessionCardStats(sql, sessionId, session[0].card_ids);
  const absent = session[0].course_id
    ? await sql`
        SELECT cm.user_id, COALESCE(u.display_name, u.user_name, 'Ученик') AS name, u.avatar_key
        FROM course_members cm
        JOIN users u ON u.id = cm.user_id
        WHERE cm.course_id = ${session[0].course_id}::uuid AND cm.role = 'student'
          AND cm.user_id NOT IN (
            SELECT user_id FROM test_participants WHERE session_id = ${sessionId}::uuid
          )
        ORDER BY name
      `
    : [];

  return res.status(200).json({
    byCard,
    absent: absent.map((a) => ({
      userId: a.user_id,
      name: a.name,
      avatarKey: a.avatar_key || null,
    })),
    purpose: session[0].purpose || null,
    courseId: session[0].course_id || null,
    startedAt: session[0].started_at || null,
    finishedAt: session[0].finished_at || null,
    setTitle: session[0].set_title,
    date: session[0].created_at,
    totalQuestions: session[0].question_count,
    avgScore,
    participants: participants.map((p) => ({
      name: p.display_name,
      initial: (p.display_name || '?')[0].toUpperCase(),
      score: p.score || 0,
      correct: p.correct_count,
      total: p.question_order?.length || 0,
      finished: p.finished,
      // Контроль выхода (plan/done/exam_lockdown.md)
      userId: p.user_id,
      leftReason: p.left_reason || null,
      awayCount: p.away_count || 0,
      clientExitControl: p.client_exit_control,
      avatarKey: p.avatar_key || null,
    })),
    hardestCards: hardestCards.map((c) => ({
      word: c.word,
      hint: c.hint,
      missed: Number(c.missed),
      total: Number(c.total),
    })),
  });
}

export async function getHistory(req, res, sql, userId) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const { courseId } = req.query;
  if (!courseId) {
    return res.status(400).json({ error: 'courseId is required' });
  }

  const rows = await sql`
    SELECT
      ts.id            AS "sessionId",
      cs.title         AS "setTitle",
      ts.finished_at   AS "finishedAt",
      ts.question_count AS "questionCount",
      ts.test_mode     AS "testMode",
      ts.purpose       AS "purpose",
      COUNT(tp.id)::int                                   AS "participantCount",
      COALESCE(ROUND(AVG(tp.score))::int, 0)              AS "avgScore"
    FROM test_sessions ts
    LEFT JOIN card_sets cs ON cs.id = ts.set_id
    LEFT JOIN test_participants tp ON tp.session_id = ts.id
    WHERE ts.course_id  = ${courseId}::uuid
      AND ts.teacher_id = ${userId}::uuid
      AND ts.status     = 'finished'
    GROUP BY ts.id, cs.title
    ORDER BY ts.finished_at DESC
  `;

  return res.status(200).json(rows);
}

// ─── Контроль выхода из приложения (plan/done/exam_lockdown.md) ───

/** Лобби без старта дольше этого — «забытая» сессия, плашку не показываем */
export const ACTIVE_WAITING_MAX_HOURS = 6;
/** Идущий тест дольше этого — тоже забытый (учитель закрыл приложение и не завершил) */
export const ACTIVE_RUNNING_MAX_HOURS = 12;

/**
 * GET ?action=active
 * Незавершённые тесты этого учителя (лобби и идущие) — чтобы вернуться в лобби или монитор,
 * если учитель вышел на главную (plan/new/live_test_return.md, LiveReturn 1).
 * Экзамен, у которого вышло время, но статус ещё active, остаётся в списке: учителю нужно
 * нажать «Завершить».
 */
export async function getActiveSessions(req, res, sql, userId) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  // Пустые лобби старше 10 минут — не «идущие»: закрываем, прежде чем показать список
  await closeIdleLobbies(sql, { teacherId: userId });

  const rows = await sql`
    SELECT
      ts.id             AS "sessionId",
      ts.course_id      AS "courseId",
      c.title           AS "courseTitle",
      cs.title          AS "setTitle",
      ts.status         AS "status",
      ts.code           AS "code",
      ts.test_mode      AS "testMode",
      ts.purpose        AS "purpose",
      ts.engine         AS "engine",
      ts.started_at     AS "startedAt",
      ts.created_at     AS "createdAt",
      ts.duration_sec   AS "durationSec",
      ts.question_count AS "questionCount",
      ts.time_per_question AS "timePerQuestion",
      (SELECT COUNT(*)::int FROM test_participants tp WHERE tp.session_id = ts.id)
                        AS "participantCount"
    FROM test_sessions ts
    LEFT JOIN courses c ON c.id = ts.course_id
    LEFT JOIN card_sets cs ON cs.id = ts.set_id
    WHERE ts.teacher_id = ${userId}::uuid
      AND (
        (ts.status = 'waiting'
          AND ts.created_at > NOW() - make_interval(hours => ${ACTIVE_WAITING_MAX_HOURS}::int))
        OR
        (ts.status = 'active'
          AND COALESCE(ts.started_at, ts.created_at)
              > NOW() - make_interval(hours => ${ACTIVE_RUNNING_MAX_HOURS}::int))
      )
    ORDER BY COALESCE(ts.started_at, ts.created_at) DESC
    LIMIT 20
  `;

  return res.status(200).json(rows);
}

/**
 * POST ?action=reinstate
 * Body: { sessionId, userId }  — userId ученика (как в monitor/progress_update)
 * Учитель разрешает продолжить ученику, чья попытка завершилась из-за выхода (ложное
 * срабатывание: звонок, блокировка телефона, сбой). Ученик продолжит с answer_count.
 */
export async function reinstateParticipant(req, res, sql, userId) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { sessionId, userId: studentId } = req.body || {};
  if (!sessionId || !studentId) {
    return res.status(400).json({ error: 'sessionId and userId are required' });
  }

  const session = await sql`
    SELECT status FROM test_sessions
    WHERE id = ${sessionId}::uuid AND teacher_id = ${userId}::uuid
  `;
  if (session.length === 0) {
    return res.status(403).json({ error: 'Not authorized' });
  }
  if (session[0].status !== 'active') {
    return res.status(409).json({ error: 'Test not active' });
  }

  // Только досрочно вышедших (left_reason задан) — обычное завершение (все ответы даны)
  // этим не откатить. rejoin_allowed — если ученик закрыл приложение, ему нужно снова ввести
  // код, и join не должен тут же завершить попытку как «перезапуск»; сбрасывается на
  // следующем ответе.
  const rows = await sql`
    UPDATE test_participants
    SET finished_at = NULL, score = 0, left_reason = NULL, away_at = NULL, rejoin_allowed = true
    WHERE session_id = ${sessionId}::uuid AND user_id = ${studentId}::uuid
      AND left_reason IS NOT NULL
    RETURNING user_id, display_name, answer_count, question_order
  `;
  if (rows.length === 0) {
    return res.status(404).json({ error: 'Participant has not left the test' });
  }
  const p = rows[0];
  const total = p.question_order?.length || 0;

  await logExamEvent(sql, { sessionId, userId: p.user_id, kind: 'reinstated' });
  await broadcast(sessionId, 'reinstated', { userId: p.user_id, answered: p.answer_count });
  await broadcast(sessionId, 'progress_update', {
    userId: p.user_id,
    displayName: p.display_name,
    answered: p.answer_count,
    total,
    done: false,
    left: false,
  });

  return res.status(200).json({ ok: true, answered: p.answer_count, total });
}
