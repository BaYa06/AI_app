/**
 * api/teacher.js — тесты с пропусками для учителя (plan/new/test_builder.md, этап 2).
 * Права: тест — того, кто его создал (worksheets.created_by, «Мои тесты», Tests 24); выдача и итоги —
 * учителю курса (courses.user_id). Правила теста — api/_worksheet/*.
 */
import { UUID_RE } from '../../_access.js';
import { assignedStudentsSql } from '../../_homework.js';
import {
  LANGS,
  copyVariant,
  emptyContent,
  listUnits,
  makeIdFactory,
  needsNewApp,
  requiredLevel,
  APP_LEVELS,
  parseMarkup,
  summarize,
  validate,
} from '../../_worksheet/model.js';
import {
  attemptReview,
  attemptStatus,
  compareGroups,
  endedByExit,
  filledCount,
  gapStats,
  planAccept,
} from '../../_worksheet/results.js';
import { issueStatus, parseAssign } from '../../_worksheet/settings.js';
import { finalizeExpired } from '../../_worksheet/store.js';
import { DEFAULT_TIMEZONE, formatInZone } from '../../_timezone.js';
import { generateUniqueCode } from '../../_joinCode.js';

export const MAX_TITLE = 80;
/** Предел документа теста: 300 пропусков × 5 вариантов с запасом */
export const MAX_CONTENT_BYTES = 512 * 1024;
const SOURCES = ['manual', 'paste', 'photo'];
/** Метки теста (Tests 24): «A2», «Perfekt», «контрольная» */
export const MAX_TAGS = 8;
export const MAX_TAG_LENGTH = 24;
/** Сколько групп за одну выдачу */
export const MAX_GROUPS = 10;

// push.js тянет firebase-admin — грузим только когда шлём пуш (plan/new/vercel_cpu.md, CPU 2)
const sendNotification = async (...args) =>
  (await import('../../push.js')).sendNotification(...args);

const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v);

/** Метки: строки без пустых и повторов (без учёта регистра); не массив или слишком много — null */
export function cleanTags(tags) {
  if (!Array.isArray(tags)) {
    return null;
  }
  const out = [];
  for (const t of tags) {
    if (typeof t !== 'string') {
      return null;
    }
    const tag = t.replace(/\s+/g, ' ').trim();
    if (!tag) {
      continue;
    }
    if (tag.length > MAX_TAG_LENGTH) {
      return null;
    }
    if (!out.some((o) => o.toLowerCase() === tag.toLowerCase())) {
      out.push(tag);
    }
  }
  return out.length <= MAX_TAGS ? out : null;
}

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
          !ex ||
          !Array.isArray(ex.items) ||
          ex.items.some(
            (it) =>
              !it ||
              // «Собери предложение» (Tests 31) — слова вместо частей
              !(it.kind === 'order' ? Array.isArray(it.words) : Array.isArray(it.parts))
          )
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

/** Тест (не удалённый), если его создал текущий пользователь — «Мои тесты» (Tests 24) */
/** Есть аудио, которое включает учитель на уроке (liveOnly) — выдать можно только «На уроке» */
export function hasLiveOnlyAudio(content) {
  return (content?.variants || []).some((v) =>
    (v.exercises || []).some((ex) => ex.audio?.liveOnly)
  );
}

async function ownedWorksheet(sql, id, userId) {
  const rows = await sql`
    SELECT w.* FROM worksheets w
    WHERE w.created_by = ${userId}::uuid AND w.id = ${id}::uuid AND w.deleted_at IS NULL
  `;
  return rows[0] || null;
}

function worksheetJson(w, extra = {}) {
  return {
    id: w.id,
    courseId: w.course_id ?? null,
    title: w.title,
    tags: w.tags ?? [],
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
    courseId: r.course_id ?? null,
    courseTitle: r.course_title ?? null,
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
 * GET ?courseId= (необязательно) → { worksheets: [...] } — «Мои тесты» (Tests 24), свежие первыми.
 * С courseId — тесты, созданные в этом курсе или выданные ему. У строки: сводка (summary), метки,
 * курс «где создан» (может быть null), issue — последняя неотменённая выдача (в этом курсе, если он
 * задан) или null (черновик), groups — последняя выдача в каждом курсе, куда тест выдавали.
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
    SELECT w.id, w.title, w.course_id, c.title AS course_title, w.summary, w.source, w.tags,
      w.created_at, w.updated_at, g.groups
    FROM worksheets w
    LEFT JOIN courses c ON c.id = w.course_id
    LEFT JOIN LATERAL (
      SELECT json_agg(x ORDER BY x.issued_at DESC) AS groups FROM (
        SELECT DISTINCT ON (h.course_id) h.id AS homework_id, h.course_id, hc.title AS course_title,
          h.settings, h.due_at, h.canceled_at, h.created_at AS issued_at,
          ${assignedCountSql(sql)} AS assigned,
          (SELECT COUNT(*)::int FROM homework_results r WHERE r.homework_id = h.id) AS submitted,
          (SELECT ROUND(AVG(r.score))::int FROM homework_results r WHERE r.homework_id = h.id) AS avg_score
        FROM homework h
        JOIN courses hc ON hc.id = h.course_id AND hc.user_id = ${userId}::uuid
        WHERE h.worksheet_id = w.id AND h.canceled_at IS NULL
        ORDER BY h.course_id, h.created_at DESC
      ) x
    ) g ON true
    WHERE w.created_by = ${userId}::uuid AND w.deleted_at IS NULL
      AND (${courseId}::uuid IS NULL OR w.course_id = ${courseId}::uuid OR EXISTS (
        SELECT 1 FROM homework h2
        WHERE h2.worksheet_id = w.id AND h2.course_id = ${courseId}::uuid AND h2.canceled_at IS NULL
      ))
    ORDER BY w.updated_at DESC
    LIMIT 300
  `;
  return res.status(200).json({ worksheets: rows.map((r) => listRowJson(r, courseId)) });
}

/** Строка списка: groups — свежие выдачи первыми; issue — в курсе courseId или самая свежая */
export function listRowJson(r, courseId = null) {
  const groups = (Array.isArray(r.groups) ? r.groups : []).map(issueJson);
  const issue = courseId ? groups.find((g) => g.courseId === courseId) : groups[0];
  return {
    id: r.id,
    title: r.title,
    courseId: r.course_id ?? null,
    courseTitle: r.course_title ?? null,
    tags: r.tags ?? [],
    summary: r.summary || null,
    source: r.source,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    issue: issue ?? null,
    groups,
  };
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
    SELECT h.id AS homework_id, h.course_id, hc.title AS course_title, h.settings, h.due_at,
      h.canceled_at, h.created_at AS issued_at,
      ${assignedCountSql(sql)} AS assigned,
      (SELECT COUNT(*)::int FROM homework_results r WHERE r.homework_id = h.id) AS submitted,
      (SELECT ROUND(AVG(r.score))::int FROM homework_results r WHERE r.homework_id = h.id) AS avg_score
    FROM homework h
    JOIN courses hc ON hc.id = h.course_id AND hc.user_id = ${userId}::uuid
    WHERE h.worksheet_id = ${id}::uuid
    ORDER BY h.created_at DESC
    LIMIT 50
  `;
  return res.status(200).json({
    worksheet: worksheetJson(w, {
      issues: issues.map(issueJson),
      // Адрес файлов R2 (аудио, Tests 61): ключ s/… + этот адрес = ссылка для прослушивания
      mediaBaseUrl: (process.env.R2_PUBLIC_URL || '').replace(/\/+$/, '') || null,
    }),
  });
}

/**
 * POST { courseId?, title, lang, markup?, exercises?, source?, tags? } → { worksheet, markupErrors }
 * courseId — «где создан», необязателен (Tests 24): тест живёт в «Моих тестах» учителя.
 * Пустой тест, из разметки (вставка текста, Tests 9) или из готовых упражнений варианта A
 * (из фото после проверки учителем, Tests 21). Строки с ошибкой разметки пропускаются и
 * возвращаются в markupErrors.
 */
export async function worksheetCreate(req, res, sql, userId) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const {
    courseId = null,
    lang,
    markup = null,
    exercises = null,
    source = 'manual',
  } = req.body || {};
  const title = cleanTitle((req.body || {}).title);
  const tags = cleanTags((req.body || {}).tags ?? []);
  if (courseId !== null && !isUuid(courseId)) {
    return res.status(400).json({ error: 'invalid courseId' });
  }
  if (!tags) {
    return res.status(400).json({ error: 'invalid tags', reason: 'tags' });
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
  if (exercises !== null && (markup !== null || !Array.isArray(exercises))) {
    return res.status(400).json({ error: 'invalid exercises', reason: 'content' });
  }
  if (courseId && !(await ownedCourse(sql, courseId, userId))) {
    return res.status(403).json({ error: 'Not the owner' });
  }

  const content = emptyContent(lang);
  let markupErrors = [];
  if (markup) {
    const parsed = parseMarkup(markup, { ids: makeIdFactory(content), lang });
    content.variants[0].exercises = parsed.exercises;
    markupErrors = parsed.errors;
  } else if (exercises) {
    content.variants[0].exercises = exercises;
  }
  const problem = draftProblem(content);
  if (problem) {
    const reason = problem === 'size' ? 'size' : 'content';
    return res.status(400).json({ error: `invalid ${reason}`, reason });
  }
  const rows = await sql`
    INSERT INTO worksheets (course_id, created_by, title, content, summary, source, tags)
    VALUES (${courseId}::uuid, ${userId}::uuid, ${title}, ${JSON.stringify(content)}::jsonb,
      ${JSON.stringify(summarize(content))}::jsonb, ${source}, ${tags}::text[])
    RETURNING *
  `;
  return res.status(200).json({ worksheet: worksheetJson(rows[0]), markupErrors });
}

/** Запись документа с проверкой версии: { row } или { conflict: текущая версия } */
async function writeContent(sql, id, version, content, title = null, tags = null) {
  const rows = await sql`
    UPDATE worksheets
    SET content = ${JSON.stringify(content)}::jsonb,
      summary = ${JSON.stringify(summarize(content))}::jsonb,
      title = COALESCE(${title}, title),
      tags = COALESCE(${tags}::text[], tags),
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
 * POST { id, version, content, title?, tags? } → { version, updatedAt, errors }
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
  const rawTags = (req.body || {}).tags;
  const tags = rawTags === undefined ? null : cleanTags(rawTags);
  if (rawTags !== undefined && !tags) {
    return res.status(400).json({ error: 'invalid tags', reason: 'tags' });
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
  const out = await writeContent(sql, id, version, content, title, tags);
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
  const target = courseId || w.course_id || null;
  if (target && target !== w.course_id && !(await ownedCourse(sql, target, userId))) {
    return res.status(403).json({ error: 'Not the owner' });
  }
  const title = `${w.title} (копия)`.slice(0, MAX_TITLE);
  const rows = await sql`
    INSERT INTO worksheets (course_id, created_by, title, content, summary, source, tags)
    VALUES (${target}::uuid, ${userId}::uuid, ${title}, ${JSON.stringify(w.content)}::jsonb,
      ${JSON.stringify(summarize(w.content))}::jsonb, ${w.source}, ${w.tags ?? []}::text[])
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
 * Группы выдачи (Tests 26): groups: [{ courseId, dueAt?, variants?, userIds? }] поверх общих
 * настроек; без groups — одна группа { courseId ?? курс теста, userIds }. Выбранные ученики —
 * только когда группа одна. → { groups } | { error }
 */
export function readGroups(body, worksheetCourseId) {
  const raw = Array.isArray(body.groups)
    ? body.groups
    : [{ courseId: body.courseId ?? worksheetCourseId, userIds: body.userIds ?? null }];
  if (raw.length === 0 || raw.length > MAX_GROUPS) {
    return { error: 'groups' };
  }
  const groups = [];
  for (const g of raw) {
    if (!g || typeof g !== 'object' || !isUuid(g.courseId)) {
      return { error: raw === body.groups ? 'groups' : 'courseId' };
    }
    if (groups.some((x) => x.courseId === g.courseId)) {
      return { error: 'groups' };
    }
    const userIds = g.userIds ?? null;
    const pick = userIds === null ? null : Array.isArray(userIds) ? [...new Set(userIds)] : [];
    if (pick !== null && (pick.length === 0 || !pick.every(isUuid) || raw.length > 1)) {
      return { error: 'userIds' };
    }
    const overrides = {};
    for (const key of ['dueAt', 'variants']) {
      if (g[key] !== undefined) {
        overrides[key] = g[key];
      }
    }
    groups.push({ courseId: g.courseId, pick, overrides });
  }
  return { groups };
}

/**
 * POST { worksheetId, mode, dueAt?, timeLimitMin?, variants?, reveal?, retake?, exitControl?,
 *        courseId?, userIds?, groups? } → { homework: { id, courseId, mode, dueAt }, homeworks: [...] }
 * Выдача (Tests 5): задание kind = 'worksheet' со снимком теста. mode: 'homework' — срок dueAt;
 * 'live' — на уроке, сейчас: общий конец = выдача + timeLimitMin (обязательно).
 * Нескольким группам сразу (Tests 26) — groups, у каждой свои срок и вариант, своя выдача и итоги.
 * С ошибками validate выдать нельзя (400, reason: 'content', errors). Ошибка в одной группе —
 * не выдаём никому. Ученикам — пуш «Новый тест» / «Тест на уроке» (Tests 15), только приложениям,
 * которые тест открывают.
 */
export async function worksheetAssign(req, res, sql, userId) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const body = req.body || {};
  const { worksheetId } = body;
  if (!isUuid(worksheetId)) {
    return res.status(400).json({ error: 'worksheetId required' });
  }
  const w = await ownedWorksheet(sql, worksheetId, userId);
  if (!w) {
    return res.status(404).json({ error: 'Not found' });
  }
  const read = readGroups(body, w.course_id);
  if (read.error) {
    const reason = read.error === 'courseId' ? 'courseId' : read.error;
    return res.status(400).json({ error: `invalid ${reason}`, reason });
  }
  const errors = validate(w.content);
  if (errors.length > 0) {
    return res.status(400).json({ error: 'test has errors', reason: 'content', errors });
  }
  const variantIds = w.content.variants.map((v) => v.id);
  const plans = [];
  for (const g of read.groups) {
    const parsed = parseAssign({ ...body, ...g.overrides }, variantIds);
    if (parsed.error) {
      return res
        .status(400)
        .json({ error: `invalid ${parsed.error}`, reason: parsed.error, courseId: g.courseId });
    }
    // «На уроке включаю сам» (Tests 61): дома ученик остался бы без аудио
    if (parsed.settings.mode !== 'live' && hasLiveOnlyAudio(w.content)) {
      return res
        .status(400)
        .json({ error: 'invalid liveOnly', reason: 'liveOnly', courseId: g.courseId });
    }
    plans.push({ ...g, parsed });
  }

  const ids = plans.map((p) => p.courseId);
  const courses = await sql`
    SELECT c.id, c.timezone, COALESCE(u.display_name, u.user_name) AS teacher
    FROM courses c JOIN users u ON u.id = c.user_id
    WHERE c.id = ANY(${ids}::uuid[]) AND c.user_id = ${userId}::uuid
  `;
  if (courses.length !== ids.length) {
    return res.status(403).json({ error: 'Not the owner' });
  }
  const pick = plans[0].pick;
  if (pick !== null) {
    const members = await sql`
      SELECT COUNT(*)::int AS n FROM course_members
      WHERE course_id = ${plans[0].courseId}::uuid AND role = 'student' AND user_id = ANY(${pick}::uuid[])
    `;
    if (members[0].n !== pick.length) {
      return res.status(400).json({ error: 'students not in course', reason: 'userIds' });
    }
  }

  const homeworks = [];
  for (const plan of plans) {
    homeworks.push(await issueToCourse(sql, userId, w, plan, courses));
  }
  return res.status(200).json({ homework: homeworks[0], homeworks });
}

/** Одна выдача: задание, выбранные ученики, пуш «Новый тест» ученикам этой группы */
async function issueToCourse(sql, userId, w, plan, courses) {
  const { courseId, pick, parsed } = plan;
  // Код входа на уроке (Tests 80): только у «На уроке, сейчас»; общий набор с экзаменами
  const liveCode = parsed.settings.mode === 'live' ? await generateUniqueCode(sql) : null;
  const created = await sql`
    INSERT INTO homework (course_id, created_by, title, card_ids, kind, due_at, min_score,
      assign_all, worksheet_id, worksheet_snapshot, settings, live_code)
    VALUES (${courseId}::uuid, ${userId}::uuid, ${w.title}, '{}'::uuid[], 'worksheet',
      ${parsed.dueAt.toISOString()}::timestamptz, NULL, ${pick === null}, ${w.id}::uuid,
      ${JSON.stringify(w.content)}::jsonb, ${JSON.stringify(parsed.settings)}::jsonb, ${liveCode})
    RETURNING id, due_at, live_code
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
  const course = courses.find((c) => c.id === courseId);
  const students = await sql`SELECT user_id FROM (${assignedStudentsSql(sql, homeworkId)}) a`;
  const live = parsed.settings.mode === 'live';
  const data = {
    mode: parsed.settings.mode,
    teacher: course?.teacher ?? null,
    title: w.title,
    count: listUnits(w.content.variants[0]).length,
    // Банк или сборка (Tests 37): пуш только версиям, которые такой тест видят; со сборкой —
    // «вопросов», а не «пропусков»
    newApp: needsNewApp(w.content),
    // Аудио (Tests 58): пуш только версиям, которые его играют
    ...(requiredLevel(w.content) >= APP_LEVELS.audio ? { audio: true } : {}),
    // Картинки (Tests 66): пуш только версиям, которые их показывают
    ...(requiredLevel(w.content) >= APP_LEVELS.image ? { image: true } : {}),
    // Текст для чтения (Tests 73): пуш только версиям, которые его показывают
    ...(requiredLevel(w.content) >= APP_LEVELS.text ? { text: true } : {}),
    unit: listUnits(w.content.variants[0]).some((u) => u.kind === 'order') ? 'question' : 'gap',
    minutes: parsed.settings.timeLimitMin,
    dueText: live ? null : formatInZone(created[0].due_at, course?.timezone || DEFAULT_TIMEZONE),
    homeworkId,
  };
  await Promise.allSettled(
    students.map((s) => sendNotification(sql, s.user_id, 'worksheet_assigned', data))
  );
  return {
    id: homeworkId,
    courseId,
    mode: parsed.settings.mode,
    dueAt: created[0].due_at,
    liveCode: created[0].live_code ?? null,
  };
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
  return res.status(200).json({
    ...(await loadResults(sql, hw)),
    liveAudio: liveAudioList(hw.worksheet_snapshot),
    mediaBaseUrl: (process.env.R2_PUBLIC_URL || '').replace(/\/+$/, '') || null,
  });
}

/** Прослушивания аудио по заданиям варианта ученика (Tests 64); liveOnly включал учитель — нет */
export function audioListens(snapshot, variantId, plays) {
  const v = (snapshot?.variants || []).find((x) => x.id === variantId);
  if (!v) return [];
  const out = [];
  (v.exercises || []).forEach((ex, i) => {
    if (!ex.audio || ex.audio.liveOnly) return;
    out.push({
      exercise: i + 1,
      title: ex.title || '',
      played: Number(plays?.[ex.id]) || 0,
      plays: ex.audio.plays ?? null,
    });
  });
  return out;
}

/**
 * Аудио «На уроке включаю сам» (Tests 63): учитель включает на экране «Урок идёт». Один файл —
 * одна строка, даже если он в нескольких вариантах (копия варианта оставляет тот же ключ).
 */
export function liveAudioList(snapshot) {
  const out = new Map();
  for (const v of snapshot?.variants || []) {
    (v.exercises || []).forEach((ex, i) => {
      if (!ex.audio?.liveOnly || !ex.audio.key) return;
      const have = out.get(ex.audio.key);
      if (have) {
        if (!have.variants.includes(v.id)) have.variants.push(v.id);
        return;
      }
      out.set(ex.audio.key, {
        key: ex.audio.key,
        durationSec: ex.audio.durationSec,
        exercise: i + 1,
        title: ex.title || '',
        variants: [v.id],
      });
    });
  }
  return [...out.values()];
}

/** Итоги выданного теста (общие для worksheet-results и worksheet-export) */
async function loadResults(sql, hw) {
  const homeworkId = hw.id;
  const rows = await sql`
    SELECT u.id AS user_id, COALESCE(u.display_name, u.user_name, u.email) AS name, u.avatar_key,
      a.id, a.variant_id, a.answers, a.started_at, a.deadline_at, a.submitted_at,
      a.score, a.points, a.max_points, a.away_count, a.away_at, a.captures
    FROM (${assignedStudentsSql(sql, homeworkId)}) s
    JOIN users u ON u.id = s.user_id
    LEFT JOIN worksheet_attempts a ON a.homework_id = ${homeworkId}::uuid AND a.user_id = u.id
    ORDER BY name
  `;
  const snapshot = hw.worksheet_snapshot;
  const gapsIn = Object.fromEntries(
    (snapshot?.variants || []).map((v) => [v.id, listUnits(v).length])
  );
  const students = rows.map((r) => {
    const status = attemptStatus(r);
    return {
      userId: r.user_id,
      name: r.name,
      avatarKey: r.avatar_key || null,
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
      // Скриншотов теста и разбора (Tests 88)
      captures: r.captures ?? 0,
      // Сданную попытку с замком «вернулся» не снимает: away тогда — «тест завершён выходом»
      away: status === 'writing' && !!r.away_at,
      exitEnded: endedByExit(hw, r),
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
      // Код входа на уроке (Tests 80): только пока урок идёт
      liveCode: issueStatus(hw) === 'running' ? (hw.live_code ?? null) : null,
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

/** Сколько групп сравнивать за раз (последние выдачи) */
export const MAX_COMPARE = 10;

/**
 * GET ?id= → «Сравнить группы» (Tests 27): последняя неотменённая выдача теста в каждой группе
 * учителя — средний балл, сдали N из M и пропуски, трудные везде или только в одной группе.
 * Только чтение: время попыток здесь не закрываем (это делают итоги выдачи).
 */
export async function worksheetCompare(req, res, sql, userId) {
  const { id } = req.query;
  if (!isUuid(id)) {
    return res.status(400).json({ error: 'id required' });
  }
  const w = await ownedWorksheet(sql, id, userId);
  if (!w) {
    return res.status(404).json({ error: 'Not found' });
  }
  const rows = await sql`
    SELECT * FROM (
      SELECT DISTINCT ON (h.course_id) h.*, c.title AS course_title
      FROM homework h
      JOIN courses c ON c.id = h.course_id AND c.user_id = ${userId}::uuid
      WHERE h.worksheet_id = ${id}::uuid AND h.kind = 'worksheet' AND h.canceled_at IS NULL
      ORDER BY h.course_id, h.created_at DESC
    ) last
    ORDER BY last.created_at DESC
    LIMIT ${MAX_COMPARE}
  `;
  const issues = await Promise.all(
    rows.map(async (hw) => {
      const r = await loadResults(sql, hw);
      return {
        ...r.issue,
        courseId: hw.course_id,
        courseTitle: hw.course_title,
        totals: r.totals,
        gaps: r.gaps,
      };
    })
  );
  return res.status(200).json({
    worksheet: { id: w.id, title: w.title },
    ...compareGroups(issues),
  });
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
      away_count, plays, captures
    FROM worksheet_attempts
    WHERE homework_id = ${homeworkId}::uuid AND user_id = ${studentId}::uuid
  `;
  const a = rows[0];
  if (!a) {
    return res.status(200).json({ attempt: null });
  }
  const review = attemptReview(hw.worksheet_snapshot, a);
  return res.status(200).json({
    attempt: {
      status: attemptStatus(a),
      variant: a.variant_id,
      startedAt: a.started_at,
      submittedAt: a.submitted_at,
      score: a.submitted_at ? a.score : null,
      points: review.points,
      maxPoints: review.maxPoints,
      awayCount: a.away_count ?? 0,
      captures: a.captures ?? 0,
      // Сколько раз слушал аудио заданий (Tests 64) — подсказка учителю, не балл
      listens: audioListens(hw.worksheet_snapshot, a.variant_id, a.plays),
      gaps: review.gaps,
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
