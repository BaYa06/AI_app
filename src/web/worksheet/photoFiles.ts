/**
 * Страницы листа для «Из фото» (Tests 21): файл из браузера → base64 для worksheet-extract.
 * Фото сжимаем (длинная сторона до 2000 px, JPEG): так 3 страницы с телефона укладываются в лимит
 * тела запроса. HEIC Chrome не открывает — такой файл и PDF уходят как есть.
 */
import { PHOTO_LIMITS } from './photoLogic';

export type PhotoPage = {
  id: string;
  name: string;
  mimeType: string;
  base64: string;
  /** Что показать рядом с распознанным: data-URL фото; у PDF — null */
  previewUrl: string | null;
};

export const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf';

function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

const base64Of = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1);

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('decode'));
    img.src = url;
  });
}

async function compress(dataUrl: string): Promise<string | null> {
  try {
    const img = await loadImage(dataUrl);
    const scale = Math.min(1, PHOTO_LIMITS.maxSide / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch {
    return null;
  }
}

let seq = 0;

export async function readPage(file: File): Promise<PhotoPage> {
  const raw = await readDataUrl(file);
  const type = (file.type || '').toLowerCase();
  const id = `p${++seq}`;
  if (type === 'application/pdf') {
    return { id, name: file.name, mimeType: type, base64: base64Of(raw), previewUrl: null };
  }
  const small = await compress(raw);
  if (small) {
    return {
      id,
      name: file.name,
      mimeType: 'image/jpeg',
      base64: base64Of(small),
      previewUrl: small,
    };
  }
  return {
    id,
    name: file.name,
    mimeType: type || 'image/heic',
    base64: base64Of(raw),
    previewUrl: null,
  };
}

export function totalChars(pages: PhotoPage[]): number {
  return pages.reduce((n, p) => n + p.base64.length, 0);
}
