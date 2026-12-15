-- Конструктор тестов (plan/new/test_builder.md, Tests 1). Только добавляющие изменения:
-- новые таблицы и nullable-колонки в homework. Старые версии приложения их не замечают,
-- задания с kind = 'worksheet' появятся только в Tests 5 (и только для новых версий, Tests 13).

-- Тест учителя: черновик, который правят в веб-кабинете. content — документ теста
-- (варианты → упражнения → предложения → пропуски), формат и проверка — api/_worksheet/model.js.
-- version растёт при каждом сохранении: две вкладки не затирают друг друга (409).
CREATE TABLE IF NOT EXISTS worksheets (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id   UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  created_by  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  content     JSONB NOT NULL,
  summary     JSONB,                                  -- model.summarize: пропуски, варианты (для списка)
  version     INTEGER NOT NULL DEFAULT 1,
  source      VARCHAR(10) NOT NULL DEFAULT 'manual',  -- manual | paste | photo
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_worksheets_course ON worksheets(course_id, updated_at DESC) WHERE deleted_at IS NULL;

-- Выданный тест — задание kind = 'worksheet'. Снимок content на момент выдачи: правка теста
-- потом не меняет выданное; «засчитать ответ всем» пишет в снимок. settings — время,
-- варианты, что видит ученик после сдачи, контроль выхода.
ALTER TABLE homework ADD COLUMN IF NOT EXISTS worksheet_id UUID REFERENCES worksheets(id) ON DELETE SET NULL;
ALTER TABLE homework ADD COLUMN IF NOT EXISTS worksheet_snapshot JSONB;
ALTER TABLE homework ADD COLUMN IF NOT EXISTS settings JSONB;
CREATE INDEX IF NOT EXISTS idx_homework_worksheet ON homework(worksheet_id) WHERE worksheet_id IS NOT NULL;

-- Попытка ученика: одна на задание. answers — { gapId: "текст" | исходный номер варианта },
-- сохраняются по ходу (сеть пропала — ответы не теряются). deadline_at считает сервер.
-- points — с полубаллами за опечатку, score — %.
CREATE TABLE IF NOT EXISTS worksheet_attempts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  homework_id  UUID NOT NULL REFERENCES homework(id) ON DELETE CASCADE,
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  variant_id   VARCHAR(8) NOT NULL,
  option_seed  INTEGER NOT NULL,
  started_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deadline_at  TIMESTAMPTZ,
  answers      JSONB NOT NULL DEFAULT '{}',
  saved_at     TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  score        SMALLINT,
  points       NUMERIC(6,1),
  max_points   SMALLINT,
  away_count   INTEGER NOT NULL DEFAULT 0,
  away_at      TIMESTAMPTZ,
  UNIQUE (homework_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_worksheet_attempts_user ON worksheet_attempts(user_id);
