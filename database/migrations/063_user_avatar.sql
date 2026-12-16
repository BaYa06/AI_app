-- Своя аватарка (plan/new/avatar.md, Avatar 1).
-- В колонке — только ключ файла в R2 вида a/<uuid>.jpg (адрес собирает клиент: PHOTO_BASE_URL + '/' + key).
-- NULL — аватарки нет, показываем букву. Отдельный префикс a/, чтобы уборщик фото карточек (p/) её не трогал.
-- Видят: сам пользователь и его учитель; другим ученикам сервер ключ не отдаёт.
-- Только новая nullable-колонка — старые версии приложения её не замечают.
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_key TEXT;
-- Уборщик ищет, на какие файлы a/… ещё есть ссылка (avatarGc, Avatar 3).
CREATE INDEX IF NOT EXISTS idx_users_avatar_key ON users (avatar_key) WHERE avatar_key IS NOT NULL;
