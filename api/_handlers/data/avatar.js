/**
 * api/data.js — Своя аватарка (plan/new/avatar.md, Avatar 2).
 *
 * Как фото карточек: сервер выдаёт одноразовую подписанную ссылку, телефон сам кладёт файл в R2
 * (байты мимо Vercel), потом сообщает ключ через setAvatar. В users.avatar_key — ключ a/<uuid>.jpg,
 * адрес собирает клиент. Префикс a/ отдельный: уборщик фото карточек (p/) аватарки не видит.
 * Модуль грузится лениво (api/data.js) — aws4fetch не тянется в остальные действия.
 */
import { randomUUID } from 'node:crypto';
import { HttpError } from '../../_access.js';
import { log } from '../../_log.js';
import { r2Config, presignPut, deleteObject, listObjects } from '../../_r2.js';
import {
  validatePhotoRequest,
  PHOTO_URL_TTL_SEC,
  PHOTO_GC_MIN_AGE_MS,
  PHOTO_GC_MAX_DELETES,
} from './photos.js';

export const AVATAR_KEY_RE =
  /^a\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/;

/** Смен аватарки в сутки на пользователя (общий журнал photo_uploads, ключи a/…). */
export const AVATAR_DAILY_LIMIT = 20;

export function isAvatarKey(value) {
  return typeof value === 'string' && AVATAR_KEY_RE.test(value);
}

function publicUrl(cfg, key) {
  return key && cfg?.publicUrl ? `${cfg.publicUrl}/${key}` : null;
}

export async function avatarUploadUrl(sql, me, p, _user, env = process.env) {
  const cfg = r2Config(env);
  if (!cfg) throw new HttpError(503, 'photos_unavailable');
  const { size, contentType } = validatePhotoRequest(p);

  const [{ n }] = await sql`
    SELECT COUNT(*)::int AS n FROM photo_uploads
    WHERE user_id = ${me}::uuid AND key LIKE 'a/%' AND created_at > NOW() - INTERVAL '1 day'
  `;
  if (n >= AVATAR_DAILY_LIMIT) throw new HttpError(429, 'avatar_limit');

  const key = `a/${randomUUID()}.jpg`;
  await sql`INSERT INTO photo_uploads (user_id, key) VALUES (${me}::uuid, ${key})`;
  const uploadUrl = await presignPut(cfg, key, {
    contentType,
    contentLength: size,
    expiresSec: PHOTO_URL_TTL_SEC,
  });
  return { key, uploadUrl, publicUrl: publicUrl(cfg, key), contentType };
}

/** Старый файл удаляем сразу; не вышло — не страшно, его подберёт уборщик (Avatar 3). */
async function dropFile(cfg, key, r2) {
  if (!cfg || !isAvatarKey(key)) return;
  try {
    await (r2?.deleteObject || deleteObject)(cfg, key);
  } catch (e) {
    log.error('avatar', 'delete old avatar failed', e);
  }
}

/**
 * Поставить загруженный файл аватаркой. Принимаем только ключ a/…, который этот же пользователь
 * получил в avatarUploadUrl (журнал photo_uploads хранится 2 дня) — чужой файл вписать нельзя.
 */
export async function setAvatar(sql, me, p, _user, env = process.env, r2) {
  const key = p?.key;
  if (!isAvatarKey(key)) throw new HttpError(400, 'Invalid key');
  const own = await sql`
    SELECT 1 FROM photo_uploads WHERE user_id = ${me}::uuid AND key = ${key} LIMIT 1
  `;
  if (own.length === 0) throw new HttpError(403, 'not_your_upload');

  const prev = await sql`SELECT avatar_key FROM users WHERE id = ${me}::uuid`;
  if (prev.length === 0) throw new HttpError(404, 'user_not_found');
  await sql`UPDATE users SET avatar_key = ${key} WHERE id = ${me}::uuid`;

  const cfg = r2Config(env);
  const old = prev[0].avatar_key;
  if (old && old !== key) await dropFile(cfg, old, r2);
  return { avatarKey: key, avatarUrl: publicUrl(cfg, key) };
}

/** Удалить файл аватарки (удаление аккаунта). Ошибки не пробрасывает. */
export async function deleteAvatarFile(key, env = process.env, r2) {
  await dropFile(r2Config(env), key, r2);
}

export async function removeAvatar(sql, me, _p, _user, env = process.env, r2) {
  const prev = await sql`SELECT avatar_key FROM users WHERE id = ${me}::uuid`;
  const old = prev[0]?.avatar_key ?? null;
  if (old) {
    await sql`UPDATE users SET avatar_key = NULL WHERE id = ${me}::uuid`;
    await dropFile(r2Config(env), old, r2);
  }
  return { avatarKey: null, avatarUrl: null };
}

// ─── Уборщик (Avatar 3) ────────────────────────────────────────────────────

const LIST_PAGES_MAX = 50;

/**
 * Удаляет из R2 файлы a/…, на которые не ссылается ни один users.avatar_key: загрузили, но не
 * поставили; не удалилась старая аватарка; удалённый аккаунт. Файлы моложе 48 ч не трогаем —
 * setAvatar мог ещё не дойти. Сухой прогон / удаление — тот же PHOTO_GC_DELETE, что у фото карточек.
 */
export async function avatarGc(sql, { env = process.env, now = Date.now(), r2 } = {}) {
  const cfg = r2Config(env);
  if (!cfg) throw new HttpError(503, 'photos_unavailable');
  const ops = r2 || { listObjects, deleteObject };
  const dryRun = env.PHOTO_GC_DELETE !== '1';

  const old = [];
  let listed = 0;
  let token = null;
  for (let page = 0; page < LIST_PAGES_MAX; page += 1) {
    const { items, nextToken } = await ops.listObjects(cfg, {
      prefix: 'a/',
      continuationToken: token,
    });
    listed += items.length;
    for (const it of items) {
      const isOld =
        Number.isFinite(it.lastModified) && now - it.lastModified >= PHOTO_GC_MIN_AGE_MS;
      if (isAvatarKey(it.key) && isOld) old.push(it.key);
    }
    token = nextToken;
    if (!token) break;
  }

  const used = new Set();
  for (let i = 0; i < old.length; i += 1000) {
    const chunk = old.slice(i, i + 1000);
    const rows = await sql`
      SELECT avatar_key FROM users WHERE avatar_key = ANY(${chunk}::text[])
    `;
    for (const r of rows) used.add(r.avatar_key);
  }
  const orphans = old.filter((k) => !used.has(k));
  let deleted = 0;
  if (!dryRun) {
    for (const key of orphans.slice(0, PHOTO_GC_MAX_DELETES)) {
      await ops.deleteObject(cfg, key);
      deleted += 1;
    }
  }
  return { dryRun, listed, old: old.length, orphans: orphans.length, deleted };
}
