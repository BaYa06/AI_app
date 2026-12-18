-- Вход в тест на уроке по коду (plan/new/test_builder.md, этап 16, Tests 80): у выдачи
-- «На уроке, сейчас» код из 4 цифр, ученик вводит его на вкладке «Тест», как код экзамена.
-- Коды тестов и экзаменов из одного набора (api/_joinCode.js); код действует, пока урок идёт
-- (не прошёл due_at и нет settings.closedAt) — снимать его отдельно не нужно.
-- Только новая колонка без значения — старые версии приложения её не замечают.
ALTER TABLE homework ADD COLUMN IF NOT EXISTS live_code TEXT;
CREATE INDEX IF NOT EXISTS homework_live_code_idx ON homework (live_code)
  WHERE live_code IS NOT NULL;
