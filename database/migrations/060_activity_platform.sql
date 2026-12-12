-- Платформа дня активности (админка: активные за 30 дней по Android / iPhone).
-- Сервер пишет её сам по User-Agent запроса (api/_platform.js), приложение менять не нужно.
-- Старые дни остаются NULL — в админке «неизвестно». Только добавляющее изменение.
ALTER TABLE daily_activity ADD COLUMN IF NOT EXISTS platform VARCHAR(10);
