-- Защита теста (plan/new/test_builder.md, этап 17, Tests 89): разбор с ответами ученик видит один
-- раз — на экране итога сразу после сдачи. worksheet-result ставит review_seen_at при первой
-- выдаче разбора; потом отдаёт только балл (review: null) — и старым версиям приложения тоже.
-- «Пройти ещё раз» обнуляет: у новой попытки свой разбор.
-- Только новая колонка без значения — старые версии приложения её не замечают.
ALTER TABLE worksheet_attempts ADD COLUMN IF NOT EXISTS review_seen_at TIMESTAMPTZ;
