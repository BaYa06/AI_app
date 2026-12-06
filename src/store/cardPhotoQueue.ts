/**
 * Отложенная загрузка фото карточки (plan/new/card_photos.md, Photo 6, правило 10).
 *
 * Фото выбрано → в карточке локальный адрес, в очереди синхронизации задача uploadCardPhoto.
 * Задача грузит файл в R2 и пишет ключ в карточку (сервер и локально). Очередь идёт строго по
 * порядку, поэтому задача никогда не «висит»: повтор — только при ошибке сети, остальное
 * (файл пропал, лимит, слишком большой) снимает задачу.
 *
 * Если фото заменили или убрали раньше, чем старое загрузилось, старая задача пропускается:
 * в PHOTO_PENDING хранится token последней версии фото для каждой стороны карточки.
 *
 * Сторона (plan/new/card_editor.md, Editor 5): лицо — ключ `cardId`, как и раньше (задачи,
 * поставленные до обновления, остаются в силе), оборот — `cardId:back`.
 */
import { v4 as uuid } from 'uuid';
import { SyncQueueService } from '@/services/SyncQueueService';
import { StorageService, STORAGE_KEYS } from '@/services/StorageService';
import { NeonService } from '@/services/NeonService';
import { PhotoUploadError, uploadPhoto } from '@/services/photos';
import { discardLocalPhoto } from '@/utils/photoPicker';
import { log } from '@/utils/logger';
import { Analytics } from '@/services/analytics';

export type CardPhotoSide = 'front' | 'back';

export interface UploadCardPhotoPayload {
  cardId: string;
  uri: string;
  token: string;
  /** Нет у задач до Editor 5 — это лицо */
  side?: CardPhotoSide;
  /** Уже загружено (повтор после сбоя записи в карточку) — второй раз не грузим */
  key?: string;
}

type PendingMap = Record<string, string>;

function readPending(): PendingMap {
  try {
    return StorageService.getObject<PendingMap>(STORAGE_KEYS.PHOTO_PENDING) || {};
  } catch {
    return {};
  }
}

function writePending(map: PendingMap): void {
  try {
    StorageService.setObject(STORAGE_KEYS.PHOTO_PENDING, map);
  } catch {
    // не критично
  }
}

function pendingKey(cardId: string, side: CardPhotoSide = 'front'): string {
  return side === 'back' ? `${cardId}:back` : cardId;
}

/** Новая версия фото у стороны карточки: всё, что ждёт загрузки для неё раньше, — устарело */
function supersede(cardId: string, side: CardPhotoSide, token: string | null): void {
  const map = readPending();
  const k = pendingKey(cardId, side);
  if (token) map[k] = token;
  else delete map[k];
  writePending(map);
}

function isCurrent(cardId: string, side: CardPhotoSide, token: string): boolean {
  return readPending()[pendingKey(cardId, side)] === token;
}

/** Поставить фото стороны карточки в очередь на загрузку */
export function queueCardPhotoUpload(
  cardId: string,
  uri: string,
  side: CardPhotoSide = 'front'
): void {
  const token = uuid();
  supersede(cardId, side, token);
  const payload: UploadCardPhotoPayload = { cardId, uri, token, side };
  SyncQueueService.enqueue('uploadCardPhoto', payload, 5);
}

/** Фото убрали — незагруженные версии больше не нужны. Без стороны — обе (карточку удалили). */
export function cancelCardPhotoUpload(cardId: string, side?: CardPhotoSide): void {
  if (side !== 'back') supersede(cardId, 'front', null);
  if (side !== 'front') supersede(cardId, 'back', null);
}

type ApplyKey = (cardId: string, key: string, side: CardPhotoSide) => void;
let applyKeyLocally: ApplyKey = () => {};

/** Хранилище карточек сообщает, как записать ключ в локальную карточку (без новой задачи в очередь) */
export function registerCardPhotoApplier(fn: ApplyKey): void {
  applyKeyLocally = fn;
}

export async function runUploadCardPhoto(p: UploadCardPhotoPayload): Promise<boolean> {
  const side: CardPhotoSide = p.side === 'back' ? 'back' : 'front';
  if (!isCurrent(p.cardId, side, p.token)) {
    await discardLocalPhoto(p.uri);
    return true; // фото уже заменили или убрали
  }
  try {
    if (!p.key) p.key = await uploadPhoto(p.uri);
  } catch (e) {
    if (e instanceof PhotoUploadError && e.reason === 'network') return false;
    const reason = e instanceof PhotoUploadError ? e.reason : 'error';
    log.warn('CardPhoto', 'upload dropped', reason);
    Analytics.photoUploadFailed(reason);
    supersede(p.cardId, side, null);
    return true;
  }
  if (!isCurrent(p.cardId, side, p.token)) return true; // пока грузили, фото заменили

  const ok = await NeonService.updateCard(
    p.cardId,
    side === 'back' ? { backImage: p.key } : { frontImage: p.key }
  );
  if (!ok) return false; // повторим запись, файл второй раз не грузим (key в задаче)
  supersede(p.cardId, side, null);
  applyKeyLocally(p.cardId, p.key, side);
  await discardLocalPhoto(p.uri);
  return true;
}

// Загрузка фото не зависит от задач перед ней: если очередь встала на чужом наборе, фото всё равно
// уходит в R2 (ключ остаётся в задаче, запись в карточку — когда карточка дойдёт до сервера)
SyncQueueService.registerExecutor(
  'uploadCardPhoto',
  (p) => runUploadCardPhoto(p as UploadCardPhotoPayload),
  { independent: true }
);
