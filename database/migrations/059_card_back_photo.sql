-- Фото на обороте карточки (plan/new/card_editor.md, Editor 1). Только добавляющие изменения.
-- Ключ файла в R2 вида p/<uuid>.jpg, как у cards.image_url (лицевая сторона).
ALTER TABLE cards ADD COLUMN IF NOT EXISTS back_image_url TEXT;
ALTER TABLE library_cards ADD COLUMN IF NOT EXISTS back_image_url TEXT;
-- уборщик ищет, ссылается ли кто-то на ключ
CREATE INDEX IF NOT EXISTS idx_cards_back_image_url ON cards (back_image_url) WHERE back_image_url IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_library_cards_back_image_url ON library_cards (back_image_url) WHERE back_image_url IS NOT NULL;
