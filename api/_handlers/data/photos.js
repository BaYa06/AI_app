/**
 * api/data.js — Фото карточек (plan/new/card_photos.md, Photo 2).
 *
 * Байты фото через Vercel не идут: сервер только выдаёт одноразовую подписанную ссылку, телефон сам
 * загружает файл в R2. В карточку потом пишется ключ p/<uuid>.jpg (адрес собирает клиент).
 * Модуль грузится лениво (api/data.js) — aws4fetch не тянется в остальные действия.
 */
import { randomUUID } from 'node:crypto';
import { HttpError, uuid } from '../../_access.js';
import { submitFeedback } from './feedback.js';
import { assertAdmin } from './admin.js';
import { r2Config, presignPut, listObjects, deleteObject, isPhotoKey } from '../../_r2.js';
import { IMAGE_KEYS_PATH } from '../../_worksheet/paths.js';

/** Сжатое на телефоне фото (800 px, JPEG 0.6) весит ~50–80 КБ; больше 300 КБ не принимаем. */
export const PHOTO_MAX_BYTES = 300 * 1024;
/** Загрузок в сутки на пользователя — защита от злоупотреблений. */
export const PHOTO_DAILY_LIMIT = 300;
/** Сколько живёт ссылка на загрузку. */
export const PHOTO_URL_TTL_SEC = 300;

export function validatePhotoRequest(p) {
  const size = Number(p?.size);
  if (!Number.isInteger(size) || size <= 0) throw new HttpError(400, 'size required');
  if (size > PHOTO_MAX_BYTES) throw new HttpError(413, 'photo_too_large');
  const contentType = p?.contentType ?? 'image/jpeg';
  if (contentType !== 'image/jpeg') throw new HttpError(415, 'jpeg_only');
  return { size, contentType };
}

export async function photoUploadUrl(sql, me, p, _user, env = process.env) {
  const cfg = r2Config(env);
  if (!cfg) throw new HttpError(503, 'photos_unavailable');
  const { size, contentType } = validatePhotoRequest(p);

  const [{ n }] = await sql`
    SELECT COUNT(*)::int AS n FROM photo_uploads
    WHERE user_id = ${me}::uuid AND created_at > NOW() - INTERVAL '1 day'
  `;
  if (n >= PHOTO_DAILY_LIMIT) throw new HttpError(429, 'photo_limit');

  const key = `p/${randomUUID()}.jpg`;
  await sql`INSERT INTO photo_uploads (user_id, key) VALUES (${me}::uuid, ${key})`;
  const uploadUrl = await presignPut(cfg, key, {
    contentType,
    contentLength: size,
    expiresSec: PHOTO_URL_TTL_SEC,
  });
  return {
    key,
    uploadUrl,
    publicUrl: cfg.publicUrl ? `${cfg.publicUrl}/${key}` : null,
    contentType,
  };
}

// ─── Уборщик (Photo 5) ─────────────────────────────────────────────────────

/** Не трогаем файлы моложе 48 ч: фото могли загрузить, а карточку ещё не сохранили (офлайн-очередь). */
export const PHOTO_GC_MIN_AGE_MS = 48 * 60 * 60 * 1000;
/** За один запуск — не больше стольких удалений (время функции ограничено). */
export const PHOTO_GC_MAX_DELETES = 1000;
const LIST_PAGES_MAX = 50;

/**
 * Какие из ключей ещё нужны: на них ссылается карточка пользователя или библиотеки — лицом
 * (image_url) или оборотом (back_image_url, plan/new/card_editor.md, Editor 3), картинка вопроса
 * в тесте (в том числе удалённом) или в снимке выданного теста (Tests 67: ключи те же, p/…).
 */
export async function referencedKeys(sql, keys) {
  const used = new Set();
  for (let i = 0; i < keys.length; i += 1000) {
    const chunk = keys.slice(i, i + 1000);
    const rows = await sql`
      SELECT k FROM unnest(${chunk}::text[]) AS k
      WHERE EXISTS (SELECT 1 FROM cards c WHERE c.image_url = k)
         OR EXISTS (SELECT 1 FROM cards c WHERE c.back_image_url = k)
         OR EXISTS (SELECT 1 FROM library_cards lc WHERE lc.image_url = k)
         OR EXISTS (SELECT 1 FROM library_cards lc WHERE lc.back_image_url = k)
    `;
    for (const r of rows) used.add(r.k);
    const left = chunk.filter((k) => !used.has(k));
    if (left.length) {
      const inTests = await sql`
        SELECT DISTINCT k FROM (
          SELECT jsonb_path_query(content, ${IMAGE_KEYS_PATH}::jsonpath) #>> '{}' AS k
          FROM worksheets
          UNION ALL
          SELECT jsonb_path_query(worksheet_snapshot, ${IMAGE_KEYS_PATH}::jsonpath) #>> '{}'
          FROM homework WHERE worksheet_snapshot IS NOT NULL
        ) t
        WHERE k = ANY(${left}::text[])
      `;
      for (const r of inTests) used.add(r.k);
    }
  }
  return used;
}

/**
 * Удаляет из R2 фото, на которые не ссылается ни одна карточка. Удалять файл при удалении карточки
 * нельзя: тот же ключ живёт в копиях («Поделиться», библиотека, книги).
 * dryRun — только посчитать (первую неделю на staging), удаление включает PHOTO_GC_DELETE=1.
 */
export async function photoGc(sql, { env = process.env, now = Date.now(), r2 } = {}) {
  const cfg = r2Config(env);
  if (!cfg) throw new HttpError(503, 'photos_unavailable');
  const ops = r2 || { listObjects, deleteObject };
  const dryRun = env.PHOTO_GC_DELETE !== '1';

  const old = [];
  let listed = 0;
  let token = null;
  for (let page = 0; page < LIST_PAGES_MAX; page += 1) {
    const { items, nextToken } = await ops.listObjects(cfg, { continuationToken: token });
    listed += items.length;
    for (const it of items) {
      // Только наши ключи p/<uuid>.jpg — посторонние файлы в бакете не трогаем
      const isOld =
        Number.isFinite(it.lastModified) && now - it.lastModified >= PHOTO_GC_MIN_AGE_MS;
      if (isPhotoKey(it.key) && isOld) {
        old.push(it.key);
      }
    }
    token = nextToken;
    if (!token) break;
  }

  const used = await referencedKeys(sql, old);
  const orphans = old.filter((k) => !used.has(k));
  let deleted = 0;
  if (!dryRun) {
    for (const key of orphans.slice(0, PHOTO_GC_MAX_DELETES)) {
      await ops.deleteObject(cfg, key);
      deleted += 1;
    }
  }
  // Журнал загрузок нужен только для суточного лимита
  await sql`DELETE FROM photo_uploads WHERE created_at < NOW() - INTERVAL '2 days'`;

  return { dryRun, listed, old: old.length, orphans: orphans.length, deleted };
}

// ─── Чужой контент (Photo 17, App Review 1.2) ─────────────────────────────

/**
 * Жалоба на фото карточки → обычное обращение в поддержку (дашборд, «Мои обращения»).
 * В тексте — ключ: по нему админ удаляет фото у всех копий (adminRemovePhoto).
 * side: 'back' — фото оборота; без него — лицо (старые клиенты).
 */
export async function reportPhoto(sql, me, p, _user, env = process.env) {
  const cardId = uuid(p?.cardId, 'cardId');
  const back = p?.side === 'back';
  const rows =
    await sql`SELECT front, image_url, back_image_url FROM cards WHERE id = ${cardId}::uuid`;
  const key = back ? rows[0]?.back_image_url : rows[0]?.image_url;
  if (!isPhotoKey(key)) throw new HttpError(404, 'no_photo');
  const base = (env.R2_PUBLIC_URL || '').replace(/\/+$/, '');
  const message = [
    `Жалоба на фото ${back ? 'оборота ' : ''}карточки «${String(rows[0].front).slice(0, 100)}»`,
    base ? `Фото: ${base}/${key}` : null,
    `Ключ: ${key}`,
  ]
    .filter(Boolean)
    .join('\n');
  return submitFeedback(sql, me, {
    kind: 'message',
    category: 'problem',
    message,
    appVersion: p?.appVersion,
    platform: p?.platform,
    osVersion: p?.osVersion,
  });
}

/**
 * Жалоба на картинку вопроса в тесте (Tests 69, App Review 1.2) → обращение в поддержку.
 * Только картинка выданного ученику теста: снимок задания, где он ученик, содержит этот ключ.
 */
export async function reportTestImage(sql, me, p, _user, env = process.env) {
  const homeworkId = uuid(p?.homeworkId, 'homeworkId');
  const key = p?.key;
  if (!isPhotoKey(key)) throw new HttpError(400, 'Invalid key');
  const rows = await sql`
    SELECT h.title FROM homework h
    JOIN course_members cm ON cm.course_id = h.course_id AND cm.user_id = ${me}::uuid
    WHERE h.id = ${homeworkId}::uuid
      AND jsonb_path_exists(h.worksheet_snapshot, ${IMAGE_KEYS_PATH}::jsonpath)
      AND ${key} IN (
        SELECT jsonb_path_query(h.worksheet_snapshot, ${IMAGE_KEYS_PATH}::jsonpath) #>> '{}'
      )
  `;
  if (!rows.length) throw new HttpError(404, 'no_photo');
  const base = (env.R2_PUBLIC_URL || '').replace(/\/+$/, '');
  const message = [
    `Жалоба на картинку в тесте «${String(rows[0].title).slice(0, 100)}»`,
    base ? `Картинка: ${base}/${key}` : null,
    `Ключ: ${key}`,
    `Задание: ${homeworkId}`,
  ]
    .filter(Boolean)
    .join('\n');
  return submitFeedback(sql, me, {
    kind: 'message',
    category: 'problem',
    message,
    appVersion: p?.appVersion,
    platform: p?.platform,
    osVersion: p?.osVersion,
  });
}

/** Админ: убрать фото у всех карточек и наборов библиотеки; файл потом удалит уборщик */
export async function adminRemovePhoto(sql, me, p) {
  await assertAdmin(sql, me);
  const key = p?.key;
  if (!isPhotoKey(key)) throw new HttpError(400, 'Invalid key');
  // Ключ может стоять на любой стороне: один файл не бывает и лицом, и оборотом, но проверяем обе
  const cards = await sql`
    UPDATE cards
    SET image_url = CASE WHEN image_url = ${key} THEN NULL ELSE image_url END,
        back_image_url = CASE WHEN back_image_url = ${key} THEN NULL ELSE back_image_url END
    WHERE image_url = ${key} OR back_image_url = ${key}
    RETURNING id
  `;
  const library = await sql`
    UPDATE library_cards
    SET image_url = CASE WHEN image_url = ${key} THEN NULL ELSE image_url END,
        back_image_url = CASE WHEN back_image_url = ${key} THEN NULL ELSE back_image_url END
    WHERE image_url = ${key} OR back_image_url = ${key}
    RETURNING id
  `;
  return { cards: cards.length, library: library.length };
}
