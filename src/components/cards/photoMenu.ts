/**
 * Пункты меню фото стороны карточки (plan/new/card_editor.md, Editor 7 и 13) — общие для
 * шторки (Android, веб) и системного меню iOS.
 */
import { Platform } from 'react-native';

export type PhotoMenuAction = 'camera' | 'gallery' | 'remove';

export interface PhotoMenuItem {
  id: PhotoMenuAction;
  title: string;
  /** SF Symbol для меню iOS */
  symbol: string;
  destructive?: boolean;
}

/**
 * Камера: на телефоне есть всегда; в вебе — только на сенсорных устройствах (там
 * `<input capture>` открывает камеру), на компьютере «Снять» открыл бы тот же выбор файла.
 */
export function canUseCamera(): boolean {
  if (Platform.OS !== 'web') return true;
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

export function photoMenuItems({
  hasPhoto,
  camera,
}: {
  hasPhoto: boolean;
  camera: boolean;
}): PhotoMenuItem[] {
  const items: PhotoMenuItem[] = [];
  if (camera) items.push({ id: 'camera', title: 'Снять', symbol: 'camera' });
  items.push({ id: 'gallery', title: 'Из галереи', symbol: 'photo.on.rectangle' });
  if (hasPhoto) {
    items.push({ id: 'remove', title: 'Убрать фото', symbol: 'trash', destructive: true });
  }
  return items;
}
