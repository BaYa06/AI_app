/**
 * api/progress.js — задания глазами ученика (plan/done/teacher_cabinet.md, Teacher 16).
 *
 * GET  my-homework       — задания ученика: несданные (в т.ч. просроченные — сдать можно позже)
 *                          и сданные за последние 3 дня; ближайшие по сроку первыми.
 *                          ?worksheets=1 — приложение умеет тесты с пропусками (plan/new/test_builder.md,
 *                          Tests 15): тогда и они, тест «на уроке» — первым. Старое приложение параметр
 *                          не шлёт и тестов не видит (оно открыло бы «Изучить» с пустым списком слов).
 *                          ?worksheets=2 — умеет и банк слов, и «Собери предложение» (Tests 31); с 1
 *                          такие тесты не отдаём (старый экран теста их не покажет).
 * POST session-complete  { cards: [{ cardId, firstTry }] } — после ЗАКОНЧЕННОЙ сессии
 *                          «Изучить» / «Повторить» (вариант Б). Засчитывает слова заданий ученика,
 *                          сданное задание фиксирует снимком (+20 алмазов, если в срок).
 *
 * Старый клиент session-complete не шлёт — задания просто не засчитываются, ничего не ломается.
 */
import { HttpError, UUID_RE } from '../../_access.js';
import { settleHomework, MAX_HOMEWORK_WORDS } from '../../_homework.js';
import { issueStatus } from '../../_worksheet/settings.js';
import { finalizeMine } from '../../_worksheet/store.js';
import {
  AUDIO_PATH,
  GAPS_PATH,
  IMAGE_PATH,
  TEXT_PATH,
  NEW_MODES_PATH,
  ORDER_PATH,
} from '../../_worksheet/paths.js';

const RECENT_SUBMITTED_DAYS = 3;
const OVERDUE_VISIBLE_DAYS = 30;

/**
 * Уровень тестов, который понимает приложение (?worksheets=): 0 — никаких, 1 — пропуски «пишет»
 * и «выбор» (Tests 15), 2 — ещё банк слов и «Собери предложение» (Tests 31), 3 — то же (диалог и
 * сопоставление не прячем), 4 — ещё аудио (Tests 58), 5 — ещё картинки (Tests 66), 6 — ещё текст
 * для чтения (Tests 73).
 */
export const MAX_WORKSHEET_LEVEL = 6;
export function worksheetLevel(value) {
  const n = Number(value);
  return n >= 6 ? 6 : n >= 5 ? 5 : n >= 4 ? 4 : n >= 2 ? 2 : n === 1 ? 1 : 0;
}

/**
 * Задания, выданные ученику me (по курсам, где он ученик), без отменённых.
 * worksheets — вместе с тестами: true или 2 — все, 1 — без банка и сборки, false/0 — без тестов.
 */
export function myHomeworkSql(sql, me, { worksheets = false } = {}) {
  const level = worksheets === true ? MAX_WORKSHEET_LEVEL : worksheetLevel(worksheets);
  return sql`
    SELECT h.id FROM homework h
    JOIN course_members cm ON cm.course_id = h.course_id
      AND cm.user_id = ${me}::uuid AND cm.role = 'student'
    WHERE h.canceled_at IS NULL
      -- Тест с пропусками (plan/new/test_builder.md, Tests 6 и 15): старое приложение показало бы
      -- «Изучить» с пустым списком слов, поэтому тест видит только то, что прислало worksheets=1
      -- Tests 31: банк слов и сборку старый экран теста не покажет — такие тесты только для 2
      -- Tests 58: аудио старое приложение не сыграет — такие тесты только для 4
      -- Tests 66: картинки старое приложение не покажет — такие тесты только для 5
      -- Tests 73: текст для чтения старое приложение не покажет — такие тесты только для 6
      AND (h.kind <> 'worksheet' OR ${level >= 6}
        OR (${level >= 5} AND NOT (h.worksheet_snapshot @? ${TEXT_PATH}::jsonpath))
        OR (${level >= 4} AND NOT (h.worksheet_snapshot @? ${IMAGE_PATH}::jsonpath)
          AND NOT (h.worksheet_snapshot @? ${TEXT_PATH}::jsonpath))
        OR (${level >= 2} AND NOT (h.worksheet_snapshot @? ${AUDIO_PATH}::jsonpath)
          AND NOT (h.worksheet_snapshot @? ${IMAGE_PATH}::jsonpath)
          AND NOT (h.worksheet_snapshot @? ${TEXT_PATH}::jsonpath))
        OR (${level >= 1} AND NOT (h.worksheet_snapshot @? ${NEW_MODES_PATH}::jsonpath)
          AND NOT (h.worksheet_snapshot @? ${AUDIO_PATH}::jsonpath)
          AND NOT (h.worksheet_snapshot @? ${IMAGE_PATH}::jsonpath)
          AND NOT (h.worksheet_snapshot @? ${TEXT_PATH}::jsonpath)))
      AND (h.assign_all OR EXISTS (
        SELECT 1 FROM homework_assignees ha WHERE ha.homework_id = h.id AND ha.user_id = ${me}::uuid
      ))
  `;
}

export async function myHomework(sql, me, { worksheets = 0 } = {}) {
  if (worksheets) {
    // Время вышло, а телефон молчал — сдаём сохранённое до того, как показать список
    await finalizeMine(sql, me);
  }
  const rows = await sql`
    SELECT h.id, h.course_id, c.title AS course_title, h.title, h.card_ids, h.due_at, h.min_score,
      h.kind, h.created_at, COALESCE(u.display_name, u.user_name) AS teacher,
      h.settings, h.canceled_at,
      CASE WHEN h.kind = 'worksheet' THEN h.worksheet_snapshot->>'lang' END AS ws_lang,
      CASE WHEN h.kind = 'worksheet'
        THEN jsonb_array_length(jsonb_path_query_array(h.worksheet_snapshot, ${GAPS_PATH}::jsonpath))
          + jsonb_array_length(jsonb_path_query_array(h.worksheet_snapshot, ${ORDER_PATH}::jsonpath))
      END AS ws_gaps,
      wa.started_at AS ws_started_at, wa.deadline_at AS ws_deadline_at,
      (SELECT COUNT(*)::int FROM cards WHERE id = ANY(h.card_ids)) AS words,
      (SELECT COALESCE(array_agg(DISTINCT set_id), '{}') FROM cards WHERE id = ANY(h.card_ids)) AS set_ids,
      (SELECT COALESCE(array_agg(hc.card_id), '{}') FROM homework_credits hc
        WHERE hc.homework_id = h.id AND hc.user_id = ${me}::uuid) AS credited_ids,
      (SELECT COALESCE(array_agg(hc.card_id), '{}') FROM homework_credits hc
        WHERE hc.homework_id = h.id AND hc.user_id = ${me}::uuid AND NOT hc.first_try_correct) AS wrong_ids,
      r.submitted_at, r.late, r.score AS result_score, r.diamonds,
      CASE WHEN h.assign_all
        THEN (SELECT COUNT(*)::int FROM course_members m
              WHERE m.course_id = h.course_id AND m.role = 'student')
        ELSE (SELECT COUNT(*)::int FROM homework_assignees ha WHERE ha.homework_id = h.id)
      END AS group_assigned,
      (SELECT COUNT(*)::int FROM homework_results gr WHERE gr.homework_id = h.id) AS group_submitted
    FROM homework h
    JOIN courses c ON c.id = h.course_id
    JOIN users u ON u.id = c.user_id
    LEFT JOIN homework_results r ON r.homework_id = h.id AND r.user_id = ${me}::uuid
    LEFT JOIN worksheet_attempts wa ON wa.homework_id = h.id AND wa.user_id = ${me}::uuid
    WHERE h.id IN (${myHomeworkSql(sql, me, { worksheets })})
      AND h.due_at > NOW() - (${OVERDUE_VISIBLE_DAYS} * INTERVAL '1 day')
      AND (r.submitted_at IS NULL
        OR r.submitted_at > NOW() - (${RECENT_SUBMITTED_DAYS} * INTERVAL '1 day'))
    ORDER BY (r.submitted_at IS NOT NULL),
      (h.kind = 'worksheet' AND h.settings->>'mode' = 'live') DESC,
      h.due_at ASC
    LIMIT 20
  `;
  return {
    homework: rows
      .filter((r) => !missedWorksheet(r) && !submittedWorksheetHidden(r))
      .map((r) => {
        const credited = r.credited_ids || [];
        const wrong = r.wrong_ids || [];
        return {
          id: r.id,
          courseId: r.course_id,
          courseTitle: r.course_title,
          title: r.title,
          // 'review' — «Повторить трудные» (Teacher 43); старый клиент поле не читает
          kind: r.kind || 'learn',
          teacher: r.teacher,
          cardIds: r.card_ids,
          setIds: r.set_ids || [],
          words: r.words,
          creditedCardIds: credited,
          wrongCardIds: wrong,
          score: credited.length
            ? Math.round((100 * (credited.length - wrong.length)) / credited.length)
            : null,
          minScore: r.min_score,
          dueAt: r.due_at,
          createdAt: r.created_at,
          submitted: r.submitted_at
            ? {
                at: r.submitted_at,
                late: !!r.late,
                // Тест с «итогами после срока»: до срока балл не показываем (Tests 19)
                score: scoreHidden(r) ? null : r.result_score,
                diamonds: r.diamonds,
              }
            : null,
          group: { assigned: r.group_assigned, submitted: r.group_submitted },
          ...(r.kind === 'worksheet' ? { worksheet: worksheetInfo(r) } : null),
        };
      }),
  };
}

/** Учитель скрыл итоги теста до срока, а срок не прошёл */
function scoreHidden(r) {
  return r.kind === 'worksheet' && r.settings?.reveal === 'none' && issueStatus(r) === 'running';
}

/** Тест закончился (урок прошёл / учитель закрыл), а ученик не сдавал — в списке ему нечего делать */
function missedWorksheet(r) {
  return r.kind === 'worksheet' && !r.submitted_at && issueStatus(r) === 'closed';
}

/**
 * Сданный тест в списке ученика не показываем (Tests 89: без истории тестов) — итог и разбор он
 * видел сразу после сдачи. Остаются: «Пройти ещё раз», пока тест идёт, и «Итоги после срока»
 * (reveal none) — чтобы увидеть балл, когда его откроют.
 */
function submittedWorksheetHidden(r) {
  if (r.kind !== 'worksheet' || !r.submitted_at) {
    return false;
  }
  const s = r.settings || {};
  if (s.retake && issueStatus(r) === 'running') {
    return false;
  }
  return s.reveal !== 'none';
}

/**
 * Поле worksheet строки задания (только у kind = 'worksheet'):
 *   mode — 'homework' (срок) / 'live' (на уроке, dueAt — общий конец);
 *   status — running / overdue (срок прошёл, сдать ещё можно) / closed;
 *   gaps, timeLimitMin, lang, reveal (что видно после сдачи), exitControl (учитель видит выходы);
 *   attempt — null (не начинал) или { startedAt, deadlineAt }.
 */
function worksheetInfo(r) {
  const settings = r.settings || {};
  return {
    mode: settings.mode === 'live' ? 'live' : 'homework',
    status: issueStatus(r),
    gaps: r.ws_gaps ?? 0,
    timeLimitMin: settings.timeLimitMin ?? null,
    lang: r.ws_lang ?? null,
    reveal: settings.reveal ?? 'full',
    exitControl: !!settings.exitControl,
    attempt: r.ws_started_at
      ? { startedAt: r.ws_started_at, deadlineAt: r.ws_deadline_at ?? null }
      : null,
  };
}

/** Входные слова: uuid, без повторов (последний ответ по слову побеждает). */
export function normalizeSessionCards(cards) {
  if (!Array.isArray(cards) || cards.length === 0 || cards.length > MAX_HOMEWORK_WORDS) {
    throw new HttpError(400, 'cards required');
  }
  const byId = new Map();
  for (const c of cards) {
    if (!c || typeof c.cardId !== 'string' || !UUID_RE.test(c.cardId)) {
      throw new HttpError(400, 'cards[].cardId must be a uuid');
    }
    byId.set(c.cardId.toLowerCase(), c.firstTry === true);
  }
  return [...byId].map(([card_id, first_try]) => ({ card_id, first_try }));
}

export async function sessionComplete(sql, me, body) {
  const cards = normalizeSessionCards(body?.cards);
  const touched = await sql`
    WITH input AS (
      SELECT * FROM json_to_recordset(${JSON.stringify(cards)}::json) AS x(card_id uuid, first_try boolean)
    ),
    mine AS (
      SELECT h.id, h.card_ids FROM homework h
      WHERE h.id IN (${myHomeworkSql(sql, me)})
        AND NOT EXISTS (SELECT 1 FROM homework_results r
          WHERE r.homework_id = h.id AND r.user_id = ${me}::uuid)
    )
    INSERT INTO homework_credits (homework_id, user_id, card_id, first_try_correct, credited_at)
    SELECT mine.id, ${me}::uuid, input.card_id, input.first_try, NOW()
    FROM mine JOIN input ON input.card_id = ANY(mine.card_ids)
    ON CONFLICT (homework_id, user_id, card_id)
      DO UPDATE SET first_try_correct = EXCLUDED.first_try_correct, credited_at = NOW()
    RETURNING homework_id
  `;
  const homeworkIds = [...new Set(touched.map((t) => t.homework_id))];
  const submitted = [];
  for (const homeworkId of homeworkIds) {
    const done = await settleHomework(sql, homeworkId, [me]);
    for (const d of done) {
      submitted.push({ homeworkId, late: !!d.late, score: d.score, diamonds: d.diamonds });
    }
  }
  return { credited: touched.length, homework: homeworkIds, submitted };
}
