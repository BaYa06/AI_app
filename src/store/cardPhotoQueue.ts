/**
 * Отложенная загрузка фото карточки (plan/new/card_photos.md, Photo 6, правило 10).
 *
 * Фото выбрано → в карточке локальный адрес, в очереди синхронизации задача uploadCardPhoto.
 * Задача грузит файл в R2 и пишет ключ в карточку (сервер и локально). Очередь идёт строго по
 * порядку, поэтому задача никогда не «висит»: повтор — только при ошибке сети, остальное
 * (файл пропал, лимит, слишком большой) снимает задачу.
 *
 * Если фото заменили или убрали раньше, чем старое загрузилось, старая задача пропускается:
 * в PHOTO_PENDING хранится token последней версии фото для каждой карточки.
 */
import { v4 as uuid } from 'uuid';
import { SyncQueueService } from '@/services/SyncQueueService';
import { StorageService, STORAGE_KEYS } from '@/services/StorageService';
import { NeonService } from '@/services/NeonService';
import { PhotoUploadError, uploadPhoto } from '@/services/photos';
import { discardLocalPhoto } from '@/utils/photoPicker';
import { log } from '@/utils/logger';
import { Analytics } from '@/services/analytics';

export interface UploadCardPhotoPayload {
  cardId: string;
  uri: string;
  token: string;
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

/** Новая версия фото у карточки: всё, что ждёт загрузки для неё раньше, — устарело */
function supersede(cardId: string, token: string | null): void {
  const map = readPending();
  if (token) map[cardId] = token;
  else delete map[cardId];
  writePending(map);
}

function isCurrent(cardId: string, token: string): boolean {
  return readPending()[cardId] === token;
}

/** Поставить фото карточки в очередь на загрузку */
export function queueCardPhotoUpload(cardId: string, uri: string): void {
  const token = uuid();
  supersede(cardId, token);
  SyncQueueService.enqueue('uploadCardPhoto', { cardId, uri, token } as UploadCardPhotoPayload, 5);
}

/** Фото убрали — незагруженные версии больше не нужны */
export function cancelCardPhotoUpload(cardId: string): void {
  supersede(cardId, null);
}

type ApplyKey = (cardId: string, key: string) => void;
let applyKeyLocally: ApplyKey = () => {};

/** Хранилище карточек сообщает, как записать ключ в локальную карточку (без новой задачи в очередь) */
export function registerCardPhotoApplier(fn: ApplyKey): void {
  applyKeyLocally = fn;
}

export async function runUploadCardPhoto(p: UploadCardPhotoPayload): Promise<boolean> {
  if (!isCurrent(p.cardId, p.token)) {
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
    supersede(p.cardId, null);
    return true;
  }
  if (!isCurrent(p.cardId, p.token)) return true; // пока грузили, фото заменили

  const ok = await NeonService.updateCard(p.cardId, { frontImage: p.key });
  if (!ok) return false; // повторим запись, файл второй раз не грузим (key в задаче)
  supersede(p.cardId, null);
  applyKeyLocally(p.cardId, p.key);
  await discardLocalPhoto(p.uri);
  return true;
}

SyncQueueService.registerExecutor('uploadCardPhoto', (p) =>
  runUploadCardPhoto(p as UploadCardPhotoPayload)
);
