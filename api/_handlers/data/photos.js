/**
 * api/data.js — Фото карточек (plan/new/card_photos.md, Photo 2).
 *
 * Байты фото через Vercel не идут: сервер только выдаёт одноразовую подписанную ссылку, телефон сам
 * загружает файл в R2. В карточку потом пишется ключ p/<uuid>.jpg (адрес собирает клиент).
 * Модуль грузится лениво (api/data.js) — aws4fetch не тянется в остальные действия.
 */
import { randomUUID } from 'node:crypto';
import { HttpError } from '../../_access.js';
import { r2Config, presignPut } from '../../_r2.js';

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
