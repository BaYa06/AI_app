/**
 * Фото карточек (plan/new/card_photos.md, Photo 6).
 *
 * В карточке (`frontImage`) лежит одно из:
 *  - ключ R2 `p/<uuid>.jpg` — фото загружено, адрес = PHOTO_BASE_URL + '/' + ключ;
 *  - локальный адрес `file://…` / `blob:…` — фото выбрано, ждёт загрузки в очереди;
 *  - `http(s)://…` — старые/внешние ссылки (книги) — показываем как есть.
 *
 * Публичный адрес бакета приходит с сервера (bootstrap, photoUploadUrl) и запоминается: так переезд
 * с r2.dev на img.flashlycards.app не требует новой сборки.
 */
import type { StorageService as StorageServiceType } from './StorageService';

/**
 * Хранилище берём лениво: этот модуль импортирует neon/profile (bootstrap), а MMKV на уровне
 * модуля ломает тесты и холодный старт тех, кому фото не нужны.
 */
function storage(): { svc: typeof StorageServiceType; key: string } | null {
  try {
    const m = require('./StorageService') as typeof import('./StorageService');
    return { svc: m.StorageService, key: m.STORAGE_KEYS.PHOTO_BASE_URL };
  } catch {
    return null;
  }
}
import { callDataApi } from './neon/core';
import { log } from '@/utils/logger';

const PHOTO_KEY_RE = /^p\/[0-9a-f-]{36}\.jpg$/;

let baseUrl: string | null | undefined;
const baseUrlListeners = new Set<() => void>();

/** Подписка на появление/смену адреса бакета — экраны с фото перерисуются сразу */
export function subscribePhotoBaseUrl(listener: () => void): () => void {
  baseUrlListeners.add(listener);
  return () => {
    baseUrlListeners.delete(listener);
  };
}

/** Текущий адрес бакета (null — ещё неизвестен) */
export function getPhotoBaseUrl(): string | null {
  return readBaseUrl();
}

function readBaseUrl(): string | null {
  if (baseUrl === undefined) {
    try {
      const st = storage();
      baseUrl = (st && st.svc.getString(st.key)) || null;
    } catch {
      baseUrl = null;
    }
  }
  return baseUrl;
}

/** Запомнить публичный адрес фото (пусто/неизвестно — не трогаем сохранённый) */
export function setPhotoBaseUrl(url: string | null | undefined): void {
  if (!url) return;
  const clean = url.replace(/\/+$/, '');
  if (clean === readBaseUrl()) return;
  baseUrl = clean;
  for (const listener of baseUrlListeners) listener();
  try {
    const st = storage();
    st?.svc.setString(st.key, clean);
  } catch {
    // не критично — адрес придёт снова при следующем запуске
  }
}

export function isPhotoKey(value: unknown): value is string {
  return typeof value === 'string' && PHOTO_KEY_RE.test(value);
}

/** Фото ещё на устройстве — ждёт загрузки */
export function isLocalPhoto(value: unknown): value is string {
  return typeof value === 'string' && /^(file|blob|content|ph|data):/.test(value);
}

/** Адрес для <Image>; null — фото нет или адрес бакета ещё неизвестен */
export function photoUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  if (isPhotoKey(value)) {
    const base = readBaseUrl();
    return base ? `${base}/${value}` : null;
  }
  if (isLocalPhoto(value) || /^https?:\/\//.test(value)) return value;
  return null;
}

/**
 * Почему загрузка не удалась: network — повторить позже, остальное — повтор не поможет.
 * blocked — браузер не пустил файл в хранилище (нет правила CORS у бакета для этого сайта).
 */
export class PhotoUploadError extends Error {
  constructor(
    public reason: 'network' | 'missing' | 'too_large' | 'limit' | 'unavailable' | 'blocked'
  ) {
    super(reason);
  }
}

/**
 * Пожаловаться на фото чужой карточки (Photo 17) → обращение в поддержку.
 * side 'back' — фото оборота (plan/new/card_editor.md, Editor 3).
 * true — отправлено; 'limit' — дневной лимит обращений; null — ошибка сети.
 */
export async function reportCardPhoto(
  cardId: string,
  side: 'front' | 'back' = 'front'
): Promise<true | 'limit' | null> {
  try {
    const body = side === 'back' ? { cardId, side } : { cardId };
    const ok = await callDataApi<boolean>('reportPhoto', body, 'POST', true);
    return ok === true ? true : null;
  } catch (e) {
    return (e as { status?: number } | null)?.status === 429 ? 'limit' : null;
  }
}

/**
 * Пожаловаться на картинку вопроса в тесте (Tests 69, App Review 1.2) → обращение в поддержку.
 * true — отправлено; 'limit' — дневной лимит обращений; null — ошибка.
 */
export async function reportTestImage(
  homeworkId: string,
  key: string
): Promise<true | 'limit' | null> {
  try {
    const ok = await callDataApi<boolean>('reportTestImage', { homeworkId, key }, 'POST', true);
    return ok === true ? true : null;
  } catch (e) {
    return (e as { status?: number } | null)?.status === 429 ? 'limit' : null;
  }
}

interface UploadTicket {
  key: string;
  uploadUrl: string;
  publicUrl: string | null;
}

async function readLocal(uri: string): Promise<Blob> {
  let res: Response;
  try {
    res = await fetch(uri);
  } catch {
    throw new PhotoUploadError('missing');
  }
  if (!res.ok && res.status !== 0) throw new PhotoUploadError('missing');
  return res.blob();
}

/**
 * Загрузить локальное фото в R2 → ключ p/<uuid>.jpg. Байты идут прямо в R2 по одноразовой
 * подписанной ссылке (размер подписан — поэтому берём точный размер файла).
 */
export function uploadPhoto(uri: string): Promise<string> {
  return uploadToR2(uri, 'photoUploadUrl');
}

/**
 * PUT в бакет упал без ответа. В браузере при сети это почти всегда CORS: сервер только что
 * выдал ссылку, значит интернет есть, а ответ бакета браузер не показал (Tests 72).
 */
export function putFailureReason(
  _e: unknown,
  env: { web: boolean; online: boolean | undefined } = {
    // В вебе есть document; в React Native его нет (react-native тут не импортируем — тесты)
    web: typeof document !== 'undefined',
    online: typeof navigator !== 'undefined' ? navigator.onLine : undefined,
  }
): 'network' | 'blocked' {
  return env.web && env.online !== false ? 'blocked' : 'network';
}

/**
 * Общая загрузка в R2: action выдаёт ссылку (photoUploadUrl — фото карточки, avatarUploadUrl —
 * аватарка, plan/new/avatar.md) → PUT прямо в бакет → ключ.
 */
export async function uploadToR2(
  uri: string,
  action: 'photoUploadUrl' | 'avatarUploadUrl'
): Promise<string> {
  const blob = await readLocal(uri);
  if (blob.size <= 0) throw new PhotoUploadError('missing');

  let ticket: UploadTicket | null;
  try {
    ticket = await callDataApi<UploadTicket>(
      action,
      { size: blob.size, contentType: 'image/jpeg' },
      'POST',
      true
    );
  } catch (e) {
    const status = (e as { status?: number } | null)?.status;
    if (status === 413) throw new PhotoUploadError('too_large');
    if (status === 429) throw new PhotoUploadError('limit');
    if (status === 503 || status === 400) throw new PhotoUploadError('unavailable');
    throw new PhotoUploadError('network');
  }
  if (!ticket) throw new PhotoUploadError('network');
  if (ticket.publicUrl) setPhotoBaseUrl(ticket.publicUrl.slice(0, -ticket.key.length - 1));

  let put: Response;
  try {
    put = await fetch(ticket.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      body: blob,
    });
  } catch (e) {
    throw new PhotoUploadError(putFailureReason(e));
  }
  if (!put.ok) {
    log.warn('Photos', 'R2 upload failed', put.status);
    throw new PhotoUploadError(put.status >= 500 ? 'network' : 'unavailable');
  }
  return ticket.key;
}
