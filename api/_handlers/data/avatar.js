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
import { r2Config, presignPut, deleteObject } from '../../_r2.js';
import { validatePhotoRequest, PHOTO_URL_TTL_SEC } from './photos.js';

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

export async function removeAvatar(sql, me, _p, _user, env = process.env, r2) {
  const prev = await sql`SELECT avatar_key FROM users WHERE id = ${me}::uuid`;
  const old = prev[0]?.avatar_key ?? null;
  if (old) {
    await sql`UPDATE users SET avatar_key = NULL WHERE id = ${me}::uuid`;
    await dropFile(r2Config(env), old, r2);
  }
  return { avatarKey: null, avatarUrl: null };
}
