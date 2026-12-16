/**
 * Фото для карточки (plan/new/card_photos.md, Photo 6) — iOS/Android. Веб — photoPicker.web.ts.
 *
 * Сжимаем при выборе: длинная сторона ≤ 800 px, JPEG 0.6 → ~50–80 КБ. Файл копируем в папку
 * приложения: системный временный файл может исчезнуть, а фото ждёт загрузки в очереди (офлайн).
 */
import {
  launchCamera,
  launchImageLibrary,
  type ImageLibraryOptions,
} from 'react-native-image-picker';
import { log } from '@/utils/logger';

export type PhotoSource = 'camera' | 'gallery';

export interface PickedPhoto {
  /** Локальный адрес (file://…), пока фото не загружено */
  uri: string;
  /** Размер в байтах */
  size: number;
}

export class PhotoPickError extends Error {
  constructor(public reason: 'permission' | 'failed') {
    super(reason);
  }
}

export const PHOTO_MAX_SIDE = 800;
export const PHOTO_QUALITY = 0.6;

const OPTIONS: ImageLibraryOptions = {
  mediaType: 'photo',
  includeBase64: false,
  maxWidth: PHOTO_MAX_SIDE,
  maxHeight: PHOTO_MAX_SIDE,
  quality: PHOTO_QUALITY,
  selectionLimit: 1,
};

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Папка с фото, которые ещё не загружены */
async function photoDir() {
  const RNFS = (await import('react-native-fs')).default;
  const dir = `${RNFS.DocumentDirectoryPath}/card-photos`;
  if (!(await RNFS.exists(dir))) await RNFS.mkdir(dir);
  return { RNFS, dir };
}

/** Аватарка (plan/new/avatar.md): маленький круг — 400 px, JPEG 0.7 (~20–40 КБ) */
export const AVATAR_MAX_SIDE = 400;
export const AVATAR_QUALITY = 0.7;

const AVATAR_OPTIONS: ImageLibraryOptions = {
  ...OPTIONS,
  maxWidth: AVATAR_MAX_SIDE,
  maxHeight: AVATAR_MAX_SIDE,
  quality: AVATAR_QUALITY,
};

/** null — пользователь закрыл выбор */
export function pickCardPhoto(source: PhotoSource): Promise<PickedPhoto | null> {
  return pickPhoto(source, OPTIONS);
}

/** Снимок для аватарки; null — пользователь закрыл выбор */
export function pickAvatarPhoto(source: PhotoSource): Promise<PickedPhoto | null> {
  return pickPhoto(source, AVATAR_OPTIONS);
}

async function pickPhoto(
  source: PhotoSource,
  options: ImageLibraryOptions
): Promise<PickedPhoto | null> {
  const result =
    source === 'camera'
      ? await launchCamera({ ...options, saveToPhotos: false })
      : await launchImageLibrary(options);
  if (result.didCancel) return null;
  if (result.errorCode === 'permission') throw new PhotoPickError('permission');
  if (result.errorCode) {
    log.warn('PhotoPicker', 'pick failed', result.errorCode, result.errorMessage);
    throw new PhotoPickError('failed');
  }
  const asset = result.assets?.[0];
  if (!asset?.uri) return null;

  try {
    const { RNFS, dir } = await photoDir();
    const path = `${dir}/${newId()}.jpg`;
    await RNFS.copyFile(asset.uri.replace(/^file:\/\//, ''), path);
    const size = asset.fileSize || Number((await RNFS.stat(path)).size) || 0;
    return { uri: `file://${path}`, size };
  } catch (e) {
    log.warn('PhotoPicker', 'copy failed', e);
    throw new PhotoPickError('failed');
  }
}

/** Удалить локальную копию после загрузки (или когда фото убрали) — ошибки не важны */
export async function discardLocalPhoto(uri: string): Promise<void> {
  if (!uri.startsWith('file://')) return;
  try {
    const RNFS = (await import('react-native-fs')).default;
    const path = uri.replace(/^file:\/\//, '');
    if (await RNFS.exists(path)) await RNFS.unlink(path);
  } catch {
    // не критично
  }
}
