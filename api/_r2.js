/**
 * Cloudflare R2 — хранилище фото карточек (plan/new/card_photos.md).
 *
 * R2 говорит по протоколу S3; подпись запросов — aws4fetch (лёгкий, без AWS SDK: меньше CPU на холодном
 * старте, plan/new/vercel_cpu.md). Импортируется лениво, только из действий с фото.
 *
 * Переменные окружения:
 *   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET — доступ к бакету (только сервер!);
 *   R2_PUBLIC_URL — публичный адрес бакета (r2.dev или img.flashlycards.app) — для ответа клиенту.
 */
import { AwsClient, AwsV4Signer } from 'aws4fetch';

export { PHOTO_KEY_RE, isPhotoKey } from './_photoKey.js';

export function r2Config(env = process.env) {
  const accountId = env.R2_ACCOUNT_ID;
  const accessKeyId = env.R2_ACCESS_KEY_ID;
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY;
  const bucket = env.R2_BUCKET;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  return {
    accessKeyId,
    secretAccessKey,
    bucket,
    endpoint: `https://${accountId}.r2.cloudflarestorage.com/${bucket}`,
    publicUrl: (env.R2_PUBLIC_URL || '').replace(/\/+$/, ''),
  };
}

/**
 * Подписанная ссылка на загрузку одного файла (PUT). Подписаны Content-Type и Content-Length:
 * R2 отклонит файл другого типа или размера, чем заявил клиент.
 */
export async function presignPut(cfg, key, { contentType, contentLength, expiresSec = 300 }) {
  const url = new URL(`${cfg.endpoint}/${key}`);
  url.searchParams.set('X-Amz-Expires', String(expiresSec));
  const signer = new AwsV4Signer({
    method: 'PUT',
    url: url.toString(),
    headers: { 'content-type': contentType, 'content-length': String(contentLength) },
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    service: 's3',
    region: 'auto',
    signQuery: true,
    allHeaders: true,
  });
  const signed = await signer.sign();
  return signed.url.toString();
}

function client(cfg) {
  return new AwsClient({
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    service: 's3',
    region: 'auto',
  });
}

/** Страница списка объектов с префиксом (ListObjectsV2). */
export async function listObjects(cfg, { prefix = 'p/', continuationToken, maxKeys = 1000 } = {}) {
  const url = new URL(cfg.endpoint);
  url.searchParams.set('list-type', '2');
  url.searchParams.set('prefix', prefix);
  url.searchParams.set('max-keys', String(maxKeys));
  if (continuationToken) url.searchParams.set('continuation-token', continuationToken);
  const res = await client(cfg).fetch(url.toString());
  if (!res.ok) throw new Error(`R2 list failed: ${res.status}`);
  return parseListXml(await res.text());
}

/** Разбор ответа ListObjectsV2 без XML-библиотеки: нужны только Key, LastModified и токен. */
export function parseListXml(xml) {
  const items = [...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].map((m) => ({
    key: (m[1].match(/<Key>([^<]*)<\/Key>/) || [])[1] || '',
    lastModified: Date.parse((m[1].match(/<LastModified>([^<]*)<\/LastModified>/) || [])[1] || ''),
  }));
  const truncated = /<IsTruncated>true<\/IsTruncated>/.test(xml);
  const next = (xml.match(/<NextContinuationToken>([^<]*)<\/NextContinuationToken>/) || [])[1];
  return { items, nextToken: truncated ? next || null : null };
}

/** Загрузка файла с сервера (озвучка теста, Tests 60): сервер сам кладёт готовый MP3. */
export async function putObject(cfg, key, body, contentType) {
  const res = await client(cfg).fetch(`${cfg.endpoint}/${key}`, {
    method: 'PUT',
    headers: { 'content-type': contentType },
    body,
  });
  if (!res.ok) throw new Error(`R2 put failed: ${res.status}`);
}

export async function deleteObject(cfg, key) {
  const res = await client(cfg).fetch(`${cfg.endpoint}/${key}`, { method: 'DELETE' });
  if (!res.ok && res.status !== 404) throw new Error(`R2 delete failed: ${res.status}`);
}
