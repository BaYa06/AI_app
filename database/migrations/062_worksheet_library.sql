-- «Мои тесты»: один тест — много групп (plan/new/test_builder.md, Tests 24).
-- Тест принадлежит учителю (created_by); курс — только «где создан» и может быть пустым.
-- Удаление курса отвязывает его тесты (api/_handlers/teacher/courses.js), а не удаляет их.
-- Только ослабление ограничения и новые колонки с DEFAULT — старый код их не замечает.
ALTER TABLE worksheets ALTER COLUMN course_id DROP NOT NULL;
ALTER TABLE worksheets ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS idx_worksheets_owner ON worksheets(created_by, updated_at DESC) WHERE deleted_at IS NULL;
