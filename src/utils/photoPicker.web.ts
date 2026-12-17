/**
 * Фото для карточки в вебе (plan/new/card_photos.md, Photo 6): скрытый <input type="file">,
 * сжатие через canvas (800 px, JPEG 0.6). Результат — blob:-адрес; загружается сразу
 * (после перезагрузки страницы blob-адрес не живёт — очередь такую задачу просто снимет).
 * API совпадает с photoPicker.ts.
 */
export type PhotoSource = 'camera' | 'gallery';

export interface PickedPhoto {
  uri: string;
  size: number;
}

export class PhotoPickError extends Error {
  constructor(public reason: 'permission' | 'failed') {
    super(reason);
  }
}

export const PHOTO_MAX_SIDE = 800;
export const PHOTO_QUALITY = 0.6;

function chooseFile(capture: boolean): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (capture) input.setAttribute('capture', 'environment');
    input.style.display = 'none';
    let settled = false;
    const finish = (file: File | null) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(file);
    };
    input.addEventListener('change', () => finish(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => finish(null));
    document.body.appendChild(input);
    input.click();
  });
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('decode failed'));
    };
    img.src = url;
  });
}

export const AVATAR_MAX_SIDE = 400;
export const AVATAR_QUALITY = 0.7;

export function pickCardPhoto(source: PhotoSource): Promise<PickedPhoto | null> {
  return pickPhoto(source, PHOTO_MAX_SIDE, PHOTO_QUALITY);
}

/** Снимок для аватарки (plan/new/avatar.md) */
export function pickAvatarPhoto(source: PhotoSource): Promise<PickedPhoto | null> {
  return pickPhoto(source, AVATAR_MAX_SIDE, AVATAR_QUALITY);
}

async function pickPhoto(
  source: PhotoSource,
  maxSide: number,
  quality: number
): Promise<PickedPhoto | null> {
  const file = await chooseFile(source === 'camera');
  if (!file) return null;
  return compressPhotoFile(file, maxSide, quality);
}

/**
 * Сжать выбранный файл (800 px, JPEG 0.6) → blob:-адрес. Картинки вопросов в тесте (Tests 68)
 * выбирают своим <input multiple> и сжимают здесь же.
 */
export async function compressPhotoFile(
  file: File,
  maxSide = PHOTO_MAX_SIDE,
  quality = PHOTO_QUALITY
): Promise<PickedPhoto> {
  try {
    const img = await loadImage(file);
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality)
    );
    if (!blob) throw new Error('encode failed');
    return { uri: URL.createObjectURL(blob), size: blob.size };
  } catch {
    // Формат, который браузер не открыл (HEIC вне Safari и т.п.)
    throw new PhotoPickError('failed');
  }
}

export async function discardLocalPhoto(uri: string): Promise<void> {
  if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
}
