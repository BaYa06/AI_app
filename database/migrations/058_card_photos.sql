-- Фото на карточках (plan/new/card_photos.md, Photo 1). Только добавляющие изменения.
-- cards.image_url уже есть: в ней ключ файла в R2 вида p/<uuid>.jpg (адрес собирает клиент).
-- 1) фото у карточек библиотеки — чтобы импорт набора переносил ключ;
ALTER TABLE library_cards ADD COLUMN IF NOT EXISTS image_url TEXT;
-- 2) журнал выданных ссылок на загрузку — лимит 300 загрузок в сутки на пользователя;
CREATE TABLE IF NOT EXISTS photo_uploads (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_photo_uploads_user_time ON photo_uploads (user_id, created_at);
-- 3) уборщик ищет, ссылается ли кто-то на ключ.
CREATE INDEX IF NOT EXISTS idx_cards_image_url ON cards (image_url) WHERE image_url IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_library_cards_image_url ON library_cards (image_url) WHERE image_url IS NOT NULL;
