/**
 * Своя аватарка (plan/new/avatar.md, Avatar 6).
 *
 * На сервере — users.avatar_key (ключ R2 a/<uuid>.jpg), адрес = PHOTO_BASE_URL + '/' + ключ.
 * На телефоне — тот же ключ в MMKV (виден сразу при запуске, до ответа сервера) и, пока фото
 * грузится, локальный адрес выбранного снимка: аватарка меняется мгновенно.
 *
 * Свою аватарку экран берёт отсюда (useMyAvatar), чужую — из ответа сервера (avatarKey ученика
 * для учителя). Другим ученикам сервер ключ не отдаёт — у них буква.
 */
import { useSyncExternalStore } from 'react';
import type { StorageService as StorageServiceType } from './StorageService';
import { callDataApi } from './neon/core';
import { getPhotoBaseUrl, PhotoUploadError, uploadToR2 } from './photos';

const AVATAR_KEY_RE = /^a\/[0-9a-f-]{36}\.jpg$/;

export function isAvatarKey(value: unknown): value is string {
  return typeof value === 'string' && AVATAR_KEY_RE.test(value);
}

/** Адрес для <Image>: ключ a/… → base/ключ; локальный снимок — как есть; иначе null (буква) */
export function avatarUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  if (isAvatarKey(value)) {
    const base = getPhotoBaseUrl();
    return base ? `${base}/${value}` : null;
  }
  if (/^(file|blob|content|ph|data):/.test(value)) return value;
  return null;
}

// ─── Своя аватарка ─────────────────────────────────────────────────────────

export interface MyAvatar {
  /** Ключ на сервере (null — буква) */
  key: string | null;
  /** Выбранный снимок, пока грузится; показываем его вместо ключа */
  localUri: string | null;
}

/** Хранилище лениво — как в photos.ts: MMKV на уровне модуля ломает тесты и холодный старт */
function storage(): { svc: typeof StorageServiceType; key: string } | null {
  try {
    const m = require('./StorageService') as typeof import('./StorageService');
    return { svc: m.StorageService, key: m.STORAGE_KEYS.MY_AVATAR_KEY };
  } catch {
    return null;
  }
}

let state: MyAvatar | undefined;
const listeners = new Set<() => void>();

function read(): MyAvatar {
  if (state === undefined) {
    let key: string | null = null;
    try {
      const st = storage();
      const saved = st ? st.svc.getString(st.key) : null;
      key = isAvatarKey(saved) ? saved : null;
    } catch {
      key = null;
    }
    state = { key, localUri: null };
  }
  return state;
}

function write(next: MyAvatar): void {
  const prev = read();
  if (prev.key === next.key && prev.localUri === next.localUri) return;
  state = next;
  if (prev.key !== next.key) {
    try {
      const st = storage();
      if (st) {
        if (next.key) st.svc.setString(st.key, next.key);
        else st.svc.delete(st.key);
      }
    } catch {
      // не критично — ключ придёт с сервера при следующем запуске
    }
  }
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getMyAvatar(): MyAvatar {
  return read();
}

/** Своя аватарка; экран перерисуется, когда она сменится */
export function useMyAvatar(): MyAvatar {
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * Ключ с сервера (bootstrap, getProfile). undefined — сервер старый и поля не знает: не трогаем.
 * Пока снимок грузится, ответ запуска его не перебивает.
 */
export function setMyAvatarKey(key: string | null | undefined): void {
  if (key === undefined) return;
  const cur = read();
  if (cur.localUri) return;
  write({ key: isAvatarKey(key) ? key : null, localUri: null });
}

/** Выход из аккаунта: аватарка прошлого пользователя не должна мелькнуть у следующего */
export function resetMyAvatar(): void {
  state = undefined;
  write({ key: null, localUri: null });
}

/**
 * Поставить снимок аватаркой: сразу показываем локальный, грузим в R2, сообщаем серверу.
 * Ошибка → возвращаем прежнюю аватарку и пробрасываем PhotoUploadError (экран покажет тост).
 */
export async function uploadMyAvatar(localUri: string): Promise<string> {
  const before = read();
  write({ key: before.key, localUri });
  try {
    const key = await uploadToR2(localUri, 'avatarUploadUrl');
    let res: { avatarKey: string | null } | null;
    try {
      res = await callDataApi<{ avatarKey: string | null }>('setAvatar', { key }, 'POST', true);
    } catch (e) {
      const status = (e as { status?: number } | null)?.status;
      throw new PhotoUploadError(status === 400 || status === 403 ? 'unavailable' : 'network');
    }
    if (!res) throw new PhotoUploadError('network');
    write({ key, localUri: null });
    return key;
  } catch (e) {
    write({ key: before.key, localUri: null });
    throw e;
  }
}

/** Убрать аватарку. false — не вышло (нет сети), аватарка остаётся. */
export async function removeMyAvatar(): Promise<boolean> {
  try {
    const res = await callDataApi('removeAvatar', {}, 'POST', true);
    if (!res) return false;
    write({ key: null, localUri: null });
    return true;
  } catch {
    return false;
  }
}
