/**
 * Ключ фото карточки в R2: p/<uuid>.jpg (plan/new/card_photos.md). Отдельный модуль без зависимостей —
 * его берут обработчики карточек, а api/_r2.js (с aws4fetch) грузится только для загрузки и уборки.
 */
export const PHOTO_KEY_RE =
  /^p\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/;

/** Аудио задания (plan/new/test_builder.md, Tests 58): s/<uuid>.mp3 или .m4a. Не a/ — там аватарки, и их уборщик смотрит всю папку a/ */
export const AUDIO_KEY_RE =
  /^s\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp3|m4a)$/;

export function isAudioKey(value) {
  return typeof value === 'string' && AUDIO_KEY_RE.test(value);
}

export function isPhotoKey(value) {
  return typeof value === 'string' && PHOTO_KEY_RE.test(value);
}

/**
 * Фото из запроса клиента: только наш ключ. Чужие адреса (http…) молча отбрасываем — иначе в карточку
 * можно было бы вписать любую картинку из интернета, мимо лимитов и уборщика.
 */
export function optPhotoKey(value) {
  return isPhotoKey(value) ? value : null;
}
