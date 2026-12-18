-- Защита теста (plan/new/test_builder.md, этап 17, Tests 88): сколько раз ученик сделал скриншот
-- теста или разбора. iPhone запретить скриншот не может — сообщает после него; Android 14+
-- сообщает о попытке (кадр всё равно чёрный из-за FLAG_SECURE). Счёт растёт запросом
-- worksheet-capture; «Пройти ещё раз» не обнуляет — учитель видит все.
-- Только новая колонка с нулём по умолчанию — старые версии приложения её не замечают.
ALTER TABLE worksheet_attempts ADD COLUMN IF NOT EXISTS captures INTEGER NOT NULL DEFAULT 0;
