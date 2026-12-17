/**
 * Аудио в тестах (plan/new/test_builder.md, этап 13, Tests 59).
 *
 * Как фото карточек: байты через Vercel не идут — сервер выдаёт одноразовую подписанную ссылку,
 * браузер учителя сам кладёт файл в R2, в задание пишется ключ s/<uuid>.mp3|m4a. Папка s/, а не
 * a/: в a/ аватарки, их уборщик смотрит всю папку. Модуль грузится лениво (api/teacher.js,
 * api/data.js) — aws4fetch не тянется в остальные действия.
 */
import { randomUUID } from 'node:crypto';
import { HttpError, uuid } from '../../_access.js';
import { r2Config, presignPut, listObjects, deleteObject } from '../../_r2.js';
import { isAudioKey } from '../../_photoKey.js';
import { AUDIO_KEYS_PATH } from '../../_worksheet/paths.js';

/** 10 минут MP3 128 кбит/с ≈ 9,6 МБ — больше 10 МБ не принимаем */
export const AUDIO_MAX_BYTES = 10 * 1024 * 1024;
/** Загрузок в сутки на учителя (вместе с озвучкой текста, Tests 60) */
export const AUDIO_DAILY_LIMIT = 50;
export const AUDIO_URL_TTL_SEC = 600;
/** Тип файла → расширение ключа. audio/mp4 — это .m4a (запись на телефоне, iTunes) */
export const AUDIO_TYPES = { 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a' };

export function validateAudioRequest(p) {
  const size = Number(p?.size);
  if (!Number.isInteger(size) || size <= 0) throw new HttpError(400, 'size required');
  if (size > AUDIO_MAX_BYTES) throw new HttpError(413, 'audio_too_large');
  const contentType = p?.contentType;
  if (!AUDIO_TYPES[contentType]) throw new HttpError(415, 'audio_type');
  return { size, contentType, ext: AUDIO_TYPES[contentType] };
}

/** Сколько аудио учитель уже загрузил за сутки — журнал общий с фото (photo_uploads), по папке s/ */
export async function audioUploadsToday(sql, me) {
  const [{ n }] = await sql`
    SELECT COUNT(*)::int AS n FROM photo_uploads
    WHERE user_id = ${me}::uuid AND key LIKE 's/%' AND created_at > NOW() - INTERVAL '1 day'
  `;
  return n;
}

/** Новый ключ s/<uuid>.<ext> с записью в журнал; 429 audio_limit — лимит на сутки */
export async function reserveAudioKey(sql, me, ext) {
  if ((await audioUploadsToday(sql, me)) >= AUDIO_DAILY_LIMIT) {
    throw new HttpError(429, 'audio_limit');
  }
  const key = `s/${randomUUID()}.${ext}`;
  await sql`INSERT INTO photo_uploads (user_id, key) VALUES (${me}::uuid, ${key})`;
  return key;
}

/**
 * POST /api/teacher?action=worksheet-audio-url { worksheetId, contentType, size }
 * Только автор теста: ссылку получает тот, кто может сохранить задание.
 */
export async function worksheetAudioUploadUrl(sql, me, body, env = process.env) {
  const cfg = r2Config(env);
  if (!cfg) throw new HttpError(503, 'audio_unavailable');
  const worksheetId = uuid(body?.worksheetId, 'worksheetId');
  const { size, contentType, ext } = validateAudioRequest(body);
  const own = await sql`
    SELECT 1 FROM worksheets
    WHERE id = ${worksheetId}::uuid AND created_by = ${me}::uuid AND deleted_at IS NULL
  `;
  if (!own.length) throw new HttpError(404, 'not_found');
  const key = await reserveAudioKey(sql, me, ext);
  const uploadUrl = await presignPut(cfg, key, {
    contentType,
    contentLength: size,
    expiresSec: AUDIO_URL_TTL_SEC,
  });
  return {
    key,
    uploadUrl,
    publicUrl: cfg.publicUrl ? `${cfg.publicUrl}/${key}` : null,
    contentType,
  };
}

// ─── Уборщик ───────────────────────────────────────────────────────────────

/** Не трогаем файлы моложе 48 ч: загрузили, а тест ещё не сохранили */
export const AUDIO_GC_MIN_AGE_MS = 48 * 60 * 60 * 1000;
export const AUDIO_GC_MAX_DELETES = 500;
const LIST_PAGES_MAX = 20;

/**
 * Какие из ключей ещё нужны: на них ссылается тест (в том числе удалённый — его снимки в выдачах
 * живут дальше) или снимок выданного задания. Удалять файл при замене аудио нельзя: тот же ключ
 * в копиях теста и в снимках прошлых выдач.
 */
export async function referencedAudioKeys(sql, keys) {
  const used = new Set();
  for (let i = 0; i < keys.length; i += 1000) {
    const chunk = keys.slice(i, i + 1000);
    const rows = await sql`
      SELECT DISTINCT k FROM (
        SELECT jsonb_path_query(content, ${AUDIO_KEYS_PATH}::jsonpath) #>> '{}' AS k
        FROM worksheets
        UNION ALL
        SELECT jsonb_path_query(worksheet_snapshot, ${AUDIO_KEYS_PATH}::jsonpath) #>> '{}'
        FROM homework WHERE worksheet_snapshot IS NOT NULL
      ) t
      WHERE k = ANY(${chunk}::text[])
    `;
    for (const r of rows) used.add(r.k);
  }
  return used;
}

/** Удаляет из R2 аудио, на которые не ссылается ни тест, ни снимок. dryRun — как у фото */
export async function audioGc(sql, { env = process.env, now = Date.now(), r2 } = {}) {
  const cfg = r2Config(env);
  if (!cfg) throw new HttpError(503, 'audio_unavailable');
  const ops = r2 || { listObjects, deleteObject };
  const dryRun = env.PHOTO_GC_DELETE !== '1';

  const old = [];
  let listed = 0;
  let token = null;
  for (let page = 0; page < LIST_PAGES_MAX; page += 1) {
    const { items, nextToken } = await ops.listObjects(cfg, {
      prefix: 's/',
      continuationToken: token,
    });
    listed += items.length;
    for (const it of items) {
      const isOld =
        Number.isFinite(it.lastModified) && now - it.lastModified >= AUDIO_GC_MIN_AGE_MS;
      if (isAudioKey(it.key) && isOld) old.push(it.key);
    }
    token = nextToken;
    if (!token) break;
  }

  const used = await referencedAudioKeys(sql, old);
  const orphans = old.filter((k) => !used.has(k));
  let deleted = 0;
  if (!dryRun) {
    for (const key of orphans.slice(0, AUDIO_GC_MAX_DELETES)) {
      await ops.deleteObject(cfg, key);
      deleted += 1;
    }
  }
  return { dryRun, listed, old: old.length, orphans: orphans.length, deleted };
}
