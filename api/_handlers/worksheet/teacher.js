/**
 * api/teacher.js — тесты с пропусками для учителя (plan/new/test_builder.md, этап 2).
 * Права: только учитель — владелец курса (courses.user_id). Правила теста — api/_worksheet/*.
 */
import { UUID_RE } from '../../_access.js';
import { assignedStudentsSql } from '../../_homework.js';
import {
  LANGS,
  copyVariant,
  emptyContent,
  findVariant,
  listGaps,
  makeIdFactory,
  parseMarkup,
  summarize,
  validate,
} from '../../_worksheet/model.js';
import {
  attemptStatus,
  filledCount,
  gapStats,
  planAccept,
  scoreAttempt,
  sentenceText,
} from '../../_worksheet/results.js';
import { issueStatus, parseAssign } from '../../_worksheet/settings.js';
import { finalizeExpired } from '../../_worksheet/store.js';
import { DEFAULT_TIMEZONE, formatInZone } from '../../_timezone.js';

export const MAX_TITLE = 80;
/** Предел документа теста: 300 пропусков × 5 вариантов с запасом */
export const MAX_CONTENT_BYTES = 512 * 1024;
const SOURCES = ['manual', 'paste', 'photo'];

// push.js тянет firebase-admin — грузим только когда шлём пуш (plan/new/vercel_cpu.md, CPU 2)
const sendNotification = async (...args) =>
  (await import('../../push.js')).sendNotification(...args);

const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v);

function cleanTitle(title) {
  if (typeof title !== 'string') {
    return null;
  }
  const t = title.trim();
  return t && t.length <= MAX_TITLE ? t : null;
}

/**
 * Документ можно сохранить как черновик: объект нужной формы, язык из списка, не больше
 * MAX_CONTENT_BYTES. Ошибки содержания (нет верного варианта и т. п.) черновику не мешают —
 * их возвращаем редактору, а выдать с ними нельзя (Tests 5). Возвращает строку-причину или null.
 */
export function draftProblem(content) {
  if (!content || typeof content !== 'object' || Array.isArray(content)) {
    return 'content';
  }
  if (!LANGS.includes(content.lang)) {
    return 'lang';
  }
  if (!Array.isArray(content.variants) || content.variants.length === 0) {
    return 'content';
  }
  const bad = content.variants.some(
    (v) =>
      !v ||
      typeof v !== 'object' ||
      !Array.isArray(v.exercises) ||
      v.exercises.some(
        (ex) =>
          !ex || !Array.isArray(ex.items) || ex.items.some((it) => !it || !Array.isArray(it.parts))
      )
  );
  if (bad) {
    return 'content';
  }
  if (Buffer.byteLength(JSON.stringify(content), 'utf8') > MAX_CONTENT_BYTES) {
    return 'size';
  }
  return null;
}

async function ownedCourse(sql, courseId, userId) {
  const rows = await sql`
    SELECT id FROM courses WHERE id = ${courseId}::uuid AND user_id = ${userId}::uuid
  `;
  return rows.length > 0;
}

/** Тест (не удалённый), если текущий пользователь — учитель его курса */
async function ownedWorksheet(sql, id, userId) {
  const rows = await sql`
    SELECT w.* FROM worksheets w
    JOIN courses c ON c.id = w.course_id AND c.user_id = ${userId}::uuid
    WHERE w.id = ${id}::uuid AND w.deleted_at IS NULL
  `;
  return rows[0] || null;
}

function worksheetJson(w, extra = {}) {
  return {
    id: w.id,
    courseId: w.course_id,
    title: w.title,
    content: w.content,
    version: w.version,
    source: w.source,
    createdAt: w.created_at,
    updatedAt: w.updated_at,
    errors: validate(w.content),
    ...extra,
  };
}

/** Число учеников, которым выдано задание h (как в homework-list) */
const assignedCountSql = (sql) => sql`
  CASE WHEN h.assign_all
    THEN (SELECT COUNT(*)::int FROM course_members cm
          WHERE cm.course_id = h.course_id AND cm.role = 'student')
    ELSE (SELECT COUNT(*)::int FROM homework_assignees ha
          JOIN course_members cm ON cm.user_id = ha.user_id
            AND cm.course_id = h.course_id AND cm.role = 'student'
          WHERE ha.homework_id = h.id)
  END
`;

function issueJson(r) {
  const assigned = r.assigned ?? 0;
  return {
    homeworkId: r.homework_id,
    mode: r.settings?.mode || 'homework',
    status: issueStatus({ due_at: r.due_at, canceled_at: r.canceled_at, settings: r.settings }),
    dueAt: r.due_at,
    issuedAt: r.issued_at,
    assigned,
    submitted: Math.min(r.submitted ?? 0, assigned),
    avgScore: r.avg_score ?? null,
  };
}

/**
 * GET ?courseId= (необязательно) → { worksheets: [...] } — тесты курсов учителя, свежие первыми.
 * У каждого — сводка (summary) и последняя неотменённая выдача (issue) или null (черновик).
 */
export async function worksheetList(req, res, sql, userId) {
  const { courseId = null } = req.query;
  if (courseId !== null && !isUuid(courseId)) {
    return res.status(400).json({ error: 'invalid courseId' });
  }
  if (courseId && !(await ownedCourse(sql, courseId, userId))) {
    return res.status(403).json({ error: 'Not the owner' });
  }
  const rows = await sql`
    SELECT w.id, w.title, w.course_id, c.title AS course_title, w.summary, w.source,
      w.created_at, w.updated_at,
      last.id AS homework_id, last.settings, last.due_at, last.canceled_at,
      last.created_at AS issued_at, last.assigned, last.submitted, last.avg_score
    FROM worksheets w
    JOIN courses c ON c.id = w.course_id AND c.user_id = ${userId}::uuid
    LEFT JOIN LATERAL (
      SELECT h.id, h.settings, h.due_at, h.canceled_at, h.created_at,
        ${assignedCountSql(sql)} AS assigned,
        (SELECT COUNT(*)::int FROM homework_results r WHERE r.homework_id = h.id) AS submitted,
        (SELECT ROUND(AVG(r.score))::int FROM homework_results r WHERE r.homework_id = h.id) AS avg_score
      FROM homework h
      WHERE h.worksheet_id = w.id AND h.canceled_at IS NULL
      ORDER BY h.created_at DESC
      LIMIT 1
    ) last ON true
    WHERE w.deleted_at IS NULL
      AND (${courseId}::uuid IS NULL OR w.course_id = ${courseId}::uuid)
    ORDER BY w.updated_at DESC
    LIMIT 200
  `;
  return res.status(200).json({
    worksheets: rows.map((r) => ({
      id: r.id,
      title: r.title,
      courseId: r.course_id,
      courseTitle: r.course_title,
      summary: r.summary || null,
      source: r.source,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      issue: r.homework_id ? issueJson(r) : null,
    })),
  });
}

/** GET ?id= → тест целиком + ошибки validate + все выдачи (свежие первыми) */
export async function worksheetGet(req, res, sql, userId) {
  const { id } = req.query;
  if (!isUuid(id)) {
    return res.status(400).json({ error: 'id required' });
  }
  const w = await ownedWorksheet(sql, id, userId);
  if (!w) {
    return res.status(404).json({ error: 'Not found' });
  }
  const issues = await sql`
    SELECT h.id AS homework_id, h.settings, h.due_at, h.canceled_at, h.created_at AS issued_at,
      ${assignedCountSql(sql)} AS assigned,
      (SELECT COUNT(*)::int FROM homework_results r WHERE r.homework_id = h.id) AS submitted,
      (SELECT ROUND(AVG(r.score))::int FROM homework_results r WHERE r.homework_id = h.id) AS avg_score
    FROM homework h
    WHERE h.worksheet_id = ${id}::uuid
    ORDER BY h.created_at DESC
    LIMIT 50
  `;
  return res.status(200).json({ worksheet: worksheetJson(w, { issues: issues.map(issueJson) }) });
}

/**
 * POST { courseId, title, lang, markup?, source? } → { worksheet, markupErrors }
 * Пустой тест или из разметки (вставка текста, Tests 9). Строки с ошибкой разметки
 * пропускаются и возвращаются в markupErrors.
 */
export async function worksheetCreate(req, res, sql, userId) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { courseId, lang, markup = null, source = 'manual' } = req.body || {};
  const title = cleanTitle((req.body || {}).title);
  if (!isUuid(courseId)) {
    return res.status(400).json({ error: 'courseId required' });
  }
  if (!title) {
    return res.status(400).json({ error: 'invalid title', reason: 'title' });
  }
  if (!LANGS.includes(lang)) {
    return res.status(400).json({ error: 'invalid lang', reason: 'lang' });
  }
  if (!SOURCES.includes(source)) {
    return res.status(400).json({ error: 'invalid source', reason: 'source' });
  }
  if (markup !== null && (typeof markup !== 'string' || markup.length > MAX_CONTENT_BYTES)) {
    return res.status(400).json({ error: 'invalid markup', reason: 'markup' });
  }
  if (!(await ownedCourse(sql, courseId, userId))) {
    return res.status(403).json({ error: 'Not the owner' });
  }

  const content = emptyContent(lang);
  let markupErrors = [];
  if (markup) {
    const parsed = parseMarkup(markup, { ids: makeIdFactory(content) });
    content.variants[0].exercises = parsed.exercises;
    markupErrors = parsed.errors;
  }
  if (draftProblem(content)) {
    return res.status(400).json({ error: 'content too large', reason: 'size' });
  }
  const rows = await sql`
    INSERT INTO worksheets (course_id, created_by, title, content, summary, source)
    VALUES (${courseId}::uuid, ${userId}::uuid, ${title}, ${JSON.stringify(content)}::jsonb,
      ${JSON.stringify(summarize(content))}::jsonb, ${source})
    RETURNING *
  `;
  return res.status(200).json({ worksheet: worksheetJson(rows[0]), markupErrors });
}

/** Запись документа с проверкой версии: { row } или { conflict: текущая версия } */
async function writeContent(sql, id, version, content, title = null) {
  const rows = await sql`
    UPDATE worksheets
    SET content = ${JSON.stringify(content)}::jsonb,
      summary = ${JSON.stringify(summarize(content))}::jsonb,
      title = COALESCE(${title}, title),
      version = version + 1,
      updated_at = NOW()
    WHERE id = ${id}::uuid AND version = ${version} AND deleted_at IS NULL
    RETURNING *
  `;
  if (rows.length > 0) {
    return { row: rows[0] };
  }
  const cur = await sql`SELECT version FROM worksheets WHERE id = ${id}::uuid`;
  return { conflict: cur[0]?.version ?? null };
}

function sendConflict(res, version) {
  return res.status(409).json({
    error: 'Тест изменён в другой вкладке',
    reason: 'version',
    version,
  });
}

/**
 * POST { id, version, content, title? } → { version, updatedAt, errors }
 * version — та, с которой редактор начал править; чужая → 409 с текущей версией.
 */
export async function worksheetSave(req, res, sql, userId) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { id, version, content } = req.body || {};
  const rawTitle = (req.body || {}).title;
  if (!isUuid(id)) {
    return res.status(400).json({ error: 'id required' });
  }
  if (!Number.isInteger(version) || version < 1) {
    return res.status(400).json({ error: 'invalid version', reason: 'version' });
  }
  const title = rawTitle === undefined ? null : cleanTitle(rawTitle);
  if (rawTitle !== undefined && !title) {
    return res.status(400).json({ error: 'invalid title', reason: 'title' });
  }
  const problem = draftProblem(content);
  if (problem) {
    return res.status(400).json({ error: `invalid ${problem}`, reason: problem });
  }
  const w = await ownedWorksheet(sql, id, userId);
  if (!w) {
    return res.status(404).json({ error: 'Not found' });
  }
  if (w.content?.lang && content.lang !== w.content.lang) {
    // Язык меняет правила проверки — только через новый тест
    return res.status(400).json({ error: 'lang cannot change', reason: 'lang' });
  }
  const out = await writeContent(sql, id, version, content, title);
  if (out.conflict !== undefined) {
    return sendConflict(res, out.conflict);
  }
  return res.status(200).json({
    version: out.row.version,
    updatedAt: out.row.updated_at,
    errors: validate(content),
  });
}

/** POST { id, courseId? } → { worksheet } — копия «(копия)», можно в другой свой курс */
export async function worksheetDuplicate(req, res, sql, userId) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { id, courseId = null } = req.body || {};
  if (!isUuid(id) || (courseId !== null && !isUuid(courseId))) {
    return res.status(400).json({ error: 'id required' });
  }
  const w = await ownedWorksheet(sql, id, userId);
  if (!w) {
    return res.status(404).json({ error: 'Not found' });
  }
  const target = courseId || w.course_id;
  if (target !== w.course_id && !(await ownedCourse(sql, target, userId))) {
    return res.status(403).json({ error: 'Not the owner' });
  }
  const title = `${w.title} (копия)`.slice(0, MAX_TITLE);
  const rows = await sql`
    INSERT INTO worksheets (course_id, created_by, title, content, summary, source)
    VALUES (${target}::uuid, ${userId}::uuid, ${title}, ${JSON.stringify(w.content)}::jsonb,
      ${JSON.stringify(summarize(w.content))}::jsonb, ${w.source})
    RETURNING *
  `;
  return res.status(200).json({ worksheet: worksheetJson(rows[0]) });
}

/** POST { id } → { ok } — мягкое удаление; выданные задания остаются со своим снимком */
export async function worksheetDelete(req, res, sql, userId) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { id } = req.body || {};
  if (!isUuid(id)) {
    return res.status(400).json({ error: 'id required' });
  }
  const w = await ownedWorksheet(sql, id, userId);
  if (!w) {
    return res.status(404).json({ error: 'Not found' });
  }
  await sql`UPDATE worksheets SET deleted_at = NOW() WHERE id = ${id}::uuid`;
  return res.status(200).json({ ok: true });
}

/** POST { id, version, from } → { content, version, variantId } — новый вариант копией from */
export async function worksheetCopyVariant(req, res, sql, userId) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { id, version, from } = req.body || {};
  if (!isUuid(id) || !Number.isInteger(version) || typeof from !== 'string') {
    return res.status(400).json({ error: 'id, version, from required' });
  }
  const w = await ownedWorksheet(sql, id, userId);
  if (!w) {
    return res.status(404).json({ error: 'Not found' });
  }
  if (w.version !== version) {
    return sendConflict(res, w.version);
  }
  const copied = copyVariant(w.content, from);
  if (!copied) {
    return res.status(400).json({ error: 'cannot copy variant', reason: 'variant' });
  }
  if (draftProblem(copied.content)) {
    return res.status(400).json({ error: 'content too large', reason: 'size' });
  }
  const out = await writeContent(sql, id, version, copied.content);
  if (out.conflict !== undefined) {
    return sendConflict(res, out.conflict);
  }
  return res.status(200).json({
    content: copied.content,
    version: out.row.version,
    variantId: copied.variantId,
  });
}

/**
 * POST { worksheetId, mode, dueAt?, timeLimitMin?, variants?, reveal?, retake?, exitControl?,
 *        userIds? } → { homework: { id, mode, dueAt } }
 * Выдача (Tests 5): задание kind = 'worksheet' со снимком теста. mode: 'homework' — срок dueAt;
 * 'live' — на уроке, сейчас: общий конец = выдача + timeLimitMin (обязательно).
 * С ошибками validate выдать нельзя (400, reason: 'content', errors).
 * Ученикам — пуш «Новый тест» / «Тест на уроке» (Tests 15), только приложениям, которые тест открывают.
 */
export async function worksheetAssign(req, res, sql, userId) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const body = req.body || {};
  const { worksheetId, userIds = null } = body;
  if (!isUuid(worksheetId)) {
    return res.status(400).json({ error: 'worksheetId required' });
  }
  const pick = userIds === null ? null : Array.isArray(userIds) ? [...new Set(userIds)] : [];
  if (pick !== null && (pick.length === 0 || !pick.every(isUuid))) {
    return res.status(400).json({ error: 'invalid userIds', reason: 'userIds' });
  }
  const w = await ownedWorksheet(sql, worksheetId, userId);
  if (!w) {
    return res.status(404).json({ error: 'Not found' });
  }
  const errors = validate(w.content);
  if (errors.length > 0) {
    return res.status(400).json({ error: 'test has errors', reason: 'content', errors });
  }
  const variantIds = w.content.variants.map((v) => v.id);
  const parsed = parseAssign(body, variantIds);
  if (parsed.error) {
    return res.status(400).json({ error: `invalid ${parsed.error}`, reason: parsed.error });
  }
  if (pick !== null) {
    const members = await sql`
      SELECT COUNT(*)::int AS n FROM course_members
      WHERE course_id = ${w.course_id}::uuid AND role = 'student' AND user_id = ANY(${pick}::uuid[])
    `;
    if (members[0].n !== pick.length) {
      return res.status(400).json({ error: 'students not in course', reason: 'userIds' });
    }
  }

  const created = await sql`
    INSERT INTO homework (course_id, created_by, title, card_ids, kind, due_at, min_score,
      assign_all, worksheet_id, worksheet_snapshot, settings)
    VALUES (${w.course_id}::uuid, ${userId}::uuid, ${w.title}, '{}'::uuid[], 'worksheet',
      ${parsed.dueAt.toISOString()}::timestamptz, NULL, ${pick === null}, ${worksheetId}::uuid,
      ${JSON.stringify(w.content)}::jsonb, ${JSON.stringify(parsed.settings)}::jsonb)
    RETURNING id, due_at
  `;
  const homeworkId = created[0].id;
  if (pick !== null) {
    await sql`
      INSERT INTO homework_assignees (homework_id, user_id)
      SELECT ${homeworkId}::uuid, unnest(${pick}::uuid[])
      ON CONFLICT DO NOTHING
    `;
  }

  // Пуш «Новый тест» / «Тест на уроке» (Tests 15); старым версиям приложения не уходит
  // (minAppVersion), тихие часы и выключенные уведомления — в sendNotification
  const [course] = await sql`
    SELECT COALESCE(u.display_name, u.user_name) AS teacher, c.timezone
    FROM courses c JOIN users u ON u.id = c.user_id WHERE c.id = ${w.course_id}::uuid
  `;
  const students = await sql`SELECT user_id FROM (${assignedStudentsSql(sql, homeworkId)}) a`;
  const live = parsed.settings.mode === 'live';
  const data = {
    mode: parsed.settings.mode,
    teacher: course?.teacher ?? null,
    title: w.title,
    count: listGaps(w.content.variants[0]).length,
    minutes: parsed.settings.timeLimitMin,
    dueText: live ? null : formatInZone(created[0].due_at, course?.timezone || DEFAULT_TIMEZONE),
    homeworkId,
  };
  await Promise.allSettled(
    students.map((s) => sendNotification(sql, s.user_id, 'worksheet_assigned', data))
  );

  return res.status(200).json({
    homework: { id: homeworkId, mode: parsed.settings.mode, dueAt: created[0].due_at },
  });
}

// ---------- Tests 7: итоги, монитор урока, «засчитать всем», закрыть, +N минут ----------

/** Максимум «+N минут» за раз */
export const MAX_EXTEND_MIN = 60;

/** Выданный тест (homework kind = 'worksheet'), если текущий пользователь — учитель курса */
async function ownedIssue(sql, homeworkId, userId) {
  const rows = await sql`
    SELECT h.* FROM homework h
    JOIN courses c ON c.id = h.course_id AND c.user_id = ${userId}::uuid
    WHERE h.id = ${homeworkId}::uuid AND h.kind = 'worksheet'
  `;
  return rows[0] || null;
}

function minutesBetween(from, to) {
  return from && to ? Math.max(0, Math.round((new Date(to) - new Date(from)) / 60000)) : null;
}

/**
 * GET ?homeworkId= → итоги и монитор урока (веб спрашивает раз в 5 с).
 * Сначала сдаёт попытки, время которых вышло. Ответ: issue (способ, статус, конец), totals,
 * students (статус, вариант, заполнено N из M, балл, время, выходы), gaps («где ошибаются»).
 */
export async function worksheetResults(req, res, sql, userId) {
  const { homeworkId } = req.query;
  if (!isUuid(homeworkId)) {
    return res.status(400).json({ error: 'homeworkId required' });
  }
  const hw = await ownedIssue(sql, homeworkId, userId);
  if (!hw) {
    return res.status(404).json({ error: 'Not found' });
  }
  await finalizeExpired(sql, hw);
  return res.status(200).json(await loadResults(sql, hw));
}

/** Итоги выданного теста (общие для worksheet-results и worksheet-export) */
async function loadResults(sql, hw) {
  const homeworkId = hw.id;
  const rows = await sql`
    SELECT u.id AS user_id, COALESCE(u.display_name, u.user_name, u.email) AS name,
      a.id, a.variant_id, a.answers, a.started_at, a.deadline_at, a.submitted_at,
      a.score, a.points, a.max_points, a.away_count, a.away_at
    FROM (${assignedStudentsSql(sql, homeworkId)}) s
    JOIN users u ON u.id = s.user_id
    LEFT JOIN worksheet_attempts a ON a.homework_id = ${homeworkId}::uuid AND a.user_id = u.id
    ORDER BY name
  `;
  const snapshot = hw.worksheet_snapshot;
  const gapsIn = Object.fromEntries(
    (snapshot?.variants || []).map((v) => [v.id, listGaps(v).length])
  );
  const students = rows.map((r) => {
    const status = attemptStatus(r);
    return {
      userId: r.user_id,
      name: r.name,
      status,
      variant: r.variant_id || null,
      filled: r.id ? filledCount(r.answers) : 0,
      total: r.variant_id ? (gapsIn[r.variant_id] ?? 0) : null,
      score: status === 'submitted' ? r.score : null,
      points: status === 'submitted' ? Number(r.points) : null,
      startedAt: r.started_at || null,
      deadlineAt: r.deadline_at || null,
      submittedAt: r.submitted_at || null,
      minutes: minutesBetween(r.started_at, r.submitted_at),
      awayCount: r.away_count ?? 0,
      away: !!r.away_at,
    };
  });
  const submitted = students.filter((s) => s.status === 'submitted');
  const settings = hw.settings || {};
  return {
    issue: {
      homeworkId: hw.id,
      worksheetId: hw.worksheet_id,
      title: hw.title,
      lang: snapshot?.lang ?? null,
      mode: settings.mode || 'homework',
      status: issueStatus(hw),
      dueAt: hw.due_at,
      issuedAt: hw.created_at,
      timeLimitMin: settings.timeLimitMin ?? null,
      closedAt: settings.closedAt ?? null,
      settings,
    },
    totals: {
      assigned: students.length,
      submitted: submitted.length,
      writing: students.filter((s) => s.status === 'writing').length,
      notStarted: students.filter((s) => s.status === 'not_started').length,
      avgScore: submitted.length
        ? Math.round(submitted.reduce((n, s) => n + s.score, 0) / submitted.length)
        : null,
    },
    students,
    gaps: gapStats(
      snapshot,
      rows.filter((r) => r.id)
    ),
  };
}

/**
 * GET ?homeworkId= → { filename, base64 } — итоги теста в Excel (Tests 14): лист «Ученики»
 * и лист «Пропуски». Даты — в поясе курса. exceljs грузится только здесь (CPU 2).
 */
export async function worksheetExport(req, res, sql, userId) {
  const { homeworkId } = req.query;
  if (!isUuid(homeworkId)) {
    return res.status(400).json({ error: 'homeworkId required' });
  }
  const hw = await ownedIssue(sql, homeworkId, userId);
  if (!hw) {
    return res.status(404).json({ error: 'Not found' });
  }
  await finalizeExpired(sql, hw);
  const data = await loadResults(sql, hw);
  const [course] = await sql`SELECT title, timezone FROM courses WHERE id = ${hw.course_id}::uuid`;
  const { buildWorksheetWorkbook } = await import('../../_worksheetExcel.js');
  const file = await buildWorksheetWorkbook(data, {
    courseTitle: course?.title,
    timeZone: course?.timezone || DEFAULT_TIMEZONE,
  });
  return res.status(200).json(file);
}

/**
 * GET ?homeworkId=&studentId= → ответы ученика по пропускам: предложение, верный ответ,
 * ответ ученика (у выбора — текстом), вердикт и баллы. Для карточки ученика в итогах.
 */
export async function worksheetAttempt(req, res, sql, userId) {
  const { homeworkId, studentId } = req.query;
  if (!isUuid(homeworkId) || !isUuid(studentId)) {
    return res.status(400).json({ error: 'homeworkId and studentId required' });
  }
  const hw = await ownedIssue(sql, homeworkId, userId);
  if (!hw) {
    return res.status(404).json({ error: 'Not found' });
  }
  await finalizeExpired(sql, hw);
  const rows = await sql`
    SELECT id, user_id, variant_id, answers, started_at, deadline_at, submitted_at, score,
      away_count
    FROM worksheet_attempts
    WHERE homework_id = ${homeworkId}::uuid AND user_id = ${studentId}::uuid
  `;
  const a = rows[0];
  if (!a) {
    return res.status(200).json({ attempt: null });
  }
  const snapshot = hw.worksheet_snapshot;
  const variant = findVariant(snapshot, a.variant_id) || { exercises: [] };
  const scored = scoreAttempt(snapshot, a);
  const gaps = listGaps(variant).map(({ gap, number, exercise, item }) => {
    const raw = a.answers?.[gap.gap];
    const given =
      raw === undefined || raw === null || String(raw).trim() === ''
        ? null
        : gap.kind === 'choice'
          ? (gap.options[Number(raw)] ?? null)
          : String(raw);
    return {
      gapId: gap.gap,
      number,
      exercise,
      item,
      kind: gap.kind,
      sentence: sentenceText(variant.exercises[exercise - 1].items[item - 1], gap.gap),
      answer: gap.kind === 'choice' ? gap.options[gap.correct] : gap.answers[0],
      given,
      ...scored.gaps[gap.gap],
    };
  });
  return res.status(200).json({
    attempt: {
      status: attemptStatus(a),
      variant: a.variant_id,
      startedAt: a.started_at,
      submittedAt: a.submitted_at,
      score: a.submitted_at ? a.score : null,
      points: scored.points,
      maxPoints: scored.maxPoints,
      awayCount: a.away_count ?? 0,
      gaps,
    },
  });
}

/**
 * POST { homeworkId, gapId, answer, apply? } — «засчитать всем».
 * Без apply — только расчёт: у скольких и как изменится балл. С apply: true — новый снимок
 * и пересчёт сданных попыток и homework_results (алмазы не меняются). Дальнейшие сдачи
 * проверяются уже по новому снимку.
 * answer — текст («пишет») или исходный номер варианта («выбор»).
 */
export async function worksheetAccept(req, res, sql, userId) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { homeworkId, gapId, answer, apply = false } = req.body || {};
  if (!isUuid(homeworkId) || typeof gapId !== 'string') {
    return res.status(400).json({ error: 'homeworkId and gapId required' });
  }
  const hw = await ownedIssue(sql, homeworkId, userId);
  if (!hw) {
    return res.status(404).json({ error: 'Not found' });
  }
  await finalizeExpired(sql, hw);
  const attempts = await sql`
    SELECT id, user_id, variant_id, answers, submitted_at
    FROM worksheet_attempts
    WHERE homework_id = ${homeworkId}::uuid AND submitted_at IS NOT NULL
  `;
  const plan = planAccept(hw.worksheet_snapshot, gapId, answer, attempts);
  if (plan.error) {
    return res.status(400).json({ error: `cannot accept: ${plan.error}`, reason: plan.error });
  }
  if (apply !== true) {
    return res
      .status(200)
      .json({ applied: false, affected: plan.changes.length, changes: plan.changes });
  }

  // Снимок меняем, только если его не поменяли параллельно (второй «засчитать» в другой вкладке)
  const updated = await sql`
    UPDATE homework SET worksheet_snapshot = ${JSON.stringify(plan.snapshot)}::jsonb
    WHERE id = ${homeworkId}::uuid
      AND worksheet_snapshot = ${JSON.stringify(hw.worksheet_snapshot)}::jsonb
    RETURNING id
  `;
  if (updated.length === 0) {
    return res.status(409).json({ error: 'Итоги изменились, обнови страницу', reason: 'snapshot' });
  }
  for (const c of plan.changes) {
    await sql`
      UPDATE worksheet_attempts SET score = ${c.score}, points = ${c.points}
      WHERE id = ${c.attemptId}::uuid
    `;
    await sql`
      UPDATE homework_results SET score = ${c.score}
      WHERE homework_id = ${homeworkId}::uuid AND user_id = ${c.userId}::uuid
    `;
  }
  return res
    .status(200)
    .json({ applied: true, affected: plan.changes.length, changes: plan.changes });
}

/**
 * POST { homeworkId } — закрыть досрочно («Закончить для всех» на уроке). Начатые попытки
 * сдаются с тем, что сохранено; кто не начал — уже не начнёт.
 */
export async function worksheetClose(req, res, sql, userId) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { homeworkId } = req.body || {};
  if (!isUuid(homeworkId)) {
    return res.status(400).json({ error: 'homeworkId required' });
  }
  const hw = await ownedIssue(sql, homeworkId, userId);
  if (!hw) {
    return res.status(404).json({ error: 'Not found' });
  }
  const status = issueStatus(hw);
  if (status === 'closed' || status === 'canceled') {
    return res.status(409).json({ error: 'Already closed', reason: status });
  }
  const closedAt = new Date().toISOString();
  const settings = { ...(hw.settings || {}), closedAt };
  const rows = await sql`
    UPDATE homework SET settings = ${JSON.stringify(settings)}::jsonb
    WHERE id = ${homeworkId}::uuid AND canceled_at IS NULL AND (settings->>'closedAt') IS NULL
    RETURNING settings
  `;
  if (rows.length === 0) {
    return res.status(409).json({ error: 'Already closed', reason: 'closed' });
  }
  const submittedNow = await finalizeExpired(sql, { ...hw, settings });
  return res.status(200).json({ closedAt, submittedNow });
}

/**
 * POST { homeworkId, minutes } — «+N минут» на уроке (1–60): общий конец и время всех,
 * кто ещё пишет, сдвигаются вперёд. Только идущий урок.
 */
export async function worksheetExtend(req, res, sql, userId) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { homeworkId, minutes } = req.body || {};
  if (!isUuid(homeworkId)) {
    return res.status(400).json({ error: 'homeworkId required' });
  }
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_EXTEND_MIN) {
    return res.status(400).json({ error: 'invalid minutes', reason: 'minutes' });
  }
  const hw = await ownedIssue(sql, homeworkId, userId);
  if (!hw) {
    return res.status(404).json({ error: 'Not found' });
  }
  if (hw.settings?.mode !== 'live') {
    return res.status(400).json({ error: 'Only for a test in class', reason: 'mode' });
  }
  if (issueStatus(hw) !== 'running') {
    return res.status(409).json({ error: 'Class test is over', reason: 'status' });
  }
  const rows = await sql`
    UPDATE homework SET due_at = due_at + (${minutes} * INTERVAL '1 minute')
    WHERE id = ${homeworkId}::uuid AND canceled_at IS NULL AND due_at > NOW()
      AND (settings->>'closedAt') IS NULL
    RETURNING due_at
  `;
  if (rows.length === 0) {
    return res.status(409).json({ error: 'Class test is over', reason: 'status' });
  }
  await sql`
    UPDATE worksheet_attempts SET deadline_at = deadline_at + (${minutes} * INTERVAL '1 minute')
    WHERE homework_id = ${homeworkId}::uuid AND submitted_at IS NULL AND deadline_at IS NOT NULL
  `;
  return res.status(200).json({ dueAt: rows[0].due_at });
}
