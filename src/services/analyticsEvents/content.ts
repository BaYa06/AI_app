/** События: Наборы и карточки (Clean 9 — из Analytics без изменений). */
import { log } from './core';

export const contentEvents = {
  // ═══════════════════════════════════════════════════════════════════════════
  // НАБОРЫ КАРТОЧЕК
  // Зачем: понять как юзеры создают контент. Если set_created много,
  // но study_session_start мало — юзеры создают наборы, но не учатся.
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Юзер создал новый набор карточек.
   */
  setCreated: (cardCount: number, hasDescription: boolean) =>
    log('set_created', { card_count: cardCount, has_description: hasDescription }),

  /**
   * Юзер открыл детальную страницу набора.
   * Зачем: видим какие наборы просматривают, но не изучают (set_viewed без study_session_start).
   */
  setViewed: (setId: string, cardCount: number, progressPercent: number) =>
    log('set_viewed', {
      set_id: setId,
      card_count: cardCount,
      progress_percent: Math.round(progressPercent),
    }),

  /**
   * Юзер удалил набор.
   * Зачем: если удалений много — юзеры создают случайные наборы. Нужны шаблоны.
   */
  setDeleted: (cardCount: number) => log('set_deleted', { card_count: cardCount }),

  /**
   * Юзер добавил набор из публичной библиотеки в свою коллекцию.
   */
  setImportedFromLibrary: (setId: string) => log('set_imported_from_library', { set_id: setId }),

  /**
   * Юзер импортировал CSV / Anki / Quizlet.
   */
  setImportedExternal: (source: 'csv' | 'anki' | 'quizlet', cardCount: number) =>
    log('set_imported_external', { source, card_count: cardCount }),

  // ═══════════════════════════════════════════════════════════════════════════
  // КАРТОЧКИ
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Юзер создал карточку вручную.
   * Зачем: baseline для сравнения с AI-генерацией.
   */
  cardCreatedManual: () => log('card_created_manual'),

  /**
   * Карточка создана через AI-генерацию.
   */
  cardCreatedAI: () => log('card_created_ai'),

  // ═══════════════════════════════════════════════════════════════════════════
  // ФОТО НА КАРТОЧКАХ (plan/new/card_photos.md, Photo 18)
  // Зачем: доля пользователей, добавивших фото, и где загрузка ломается.
  // ═══════════════════════════════════════════════════════════════════════════

  /** Фото выбрано в редакторе карточки (до сохранения); side — с Editor 7 (card_editor.md) */
  cardPhotoAdded: (p: {
    source: 'camera' | 'gallery';
    replaced: boolean;
    side?: 'front' | 'back';
  }) =>
    log('card_photo_added', { source: p.source, replaced: p.replaced, side: p.side ?? 'front' }),

  /** Фото убрано с карточки */
  cardPhotoRemoved: (p?: { side?: 'front' | 'back' }) =>
    log('card_photo_removed', { side: p?.side ?? 'front' }),

  /** Загрузка не удалась и снята из очереди (повтор не поможет) */
  photoUploadFailed: (reason: string) => log('photo_upload_failed', { reason }),

  // ═══════════════════════════════════════════════════════════════════════════
  // СВОЯ АВАТАРКА (plan/new/avatar.md, Avatar 6)
  // Зачем: доля активных пользователей с аватаркой и где загрузка ломается.
  // ═══════════════════════════════════════════════════════════════════════════

  /** Аватарка поставлена (загружена и сохранена на сервере) */
  avatarSet: (p: { source: 'camera' | 'gallery'; replaced: boolean }) =>
    log('avatar_set', { source: p.source, replaced: p.replaced }),

  /** Аватарка убрана — снова буква */
  avatarRemoved: () => log('avatar_removed', {}),

  /** Не удалось поставить аватарку */
  avatarUploadFailed: (reason: string) => log('avatar_upload_failed', { reason }),
};
