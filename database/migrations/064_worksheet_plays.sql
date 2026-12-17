-- Аудио в тесте (plan/new/test_builder.md, этап 13, Tests 58): сколько раз ученик включал аудио
-- каждого задания — { "<exerciseId>": n }. Отдельная колонка, а не поле в answers: cleanAnswers
-- выбрасывает всё, кроме пропусков, а сохранение ответов идёт раз в 5 с. Счёт растёт запросом
-- worksheet-play при play с начала (Tests 59); «Пройти ещё раз» обнуляет.
-- Только новая колонка с пустым значением по умолчанию — старые версии приложения её не замечают.
ALTER TABLE worksheet_attempts ADD COLUMN IF NOT EXISTS plays JSONB NOT NULL DEFAULT '{}'::jsonb;
