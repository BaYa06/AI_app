import { log } from './_log.js';

/**
 * Версия схемы: при добавлении миграции в applyMigrations увеличить (и дописать файл в
 * database/migrations). Пока в app_migrations есть отметка этой версии, миграции не выполняются.
 * Правила — database/migrations/MIGRATION_GUIDE.md; проверка — `npm run db:check-migrations`.
 */
// schema_039: в 038 (official_sets_guard) и 039 (set_kind) версию не подняли — миграции не выполнились,
// и запросы с card_sets.kind падали на тестовом сервере (plan/new/set_kind.md, слабые места)
const SCHEMA_VERSION = 'schema_067';

// Один прогон на экземпляр функции (параллельные запросы ждут один и тот же промис)
let initPromise = null;

/**
 * Проверка и автоматическая инициализация БД.
 * Раньше миграции (~76 запросов, в т.ч. ALTER TABLE, блокирующие таблицы целиком) выполнялись на
 * КАЖДОМ запросе: запуск приложения шёл десятки секунд, параллельные запросы ждали друг друга на
 * блокировках, и приложение висело на экране загрузки. Теперь — один быстрый SELECT, и тот раз
 * на экземпляр функции.
 */
async function ensureDatabaseInitialized(sql) {
  if (!initPromise) {
    initPromise = runDatabaseInit(sql).catch((error) => {
      initPromise = null; // следующий запрос попробует снова
      log.error('db-init', 'Database init failed', error);
    });
  }
  return initPromise;
}

async function runDatabaseInit(sql) {
  try {
    const done = await sql`SELECT 1 FROM app_migrations WHERE name = ${SCHEMA_VERSION}`;
    if (done.length > 0) return;
  } catch {
    // app_migrations ещё нет — старая БД, выполняем миграции ниже
  }

  try {
    // Проверяем, существует ли таблица users
    const result = await sql`
      SELECT EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_name = 'users'
      );
    `;

    const exists = result[0]?.exists;

    if (!exists) {
      log.info('db-init', 'Database not initialized. Creating tables...');
      await initDatabase(sql);
      log.info('db-init', 'Database initialized successfully!');
    }

    // Миграции для существующих БД
    await applyMigrations(sql);
    await sql`INSERT INTO app_migrations (name) VALUES (${SCHEMA_VERSION}) ON CONFLICT (name) DO NOTHING`;
  } catch (error) {
    log.error('db-init', 'Error checking database', error);
    // Если произошла ошибка, пытаемся инициализировать
    await initDatabase(sql);
  }
}

/**
 * Миграции, которые применяются к уже существующей БД
 */
async function applyMigrations(sql) {
  try {
    await sql`
      ALTER TABLE card_sets
      ADD COLUMN IF NOT EXISTS is_hidden_from_students BOOLEAN NOT NULL DEFAULT false
    `;
  } catch (e) {
    log.error('db-init', 'Migration is_hidden_from_students failed', e);
  }

  // Migration: word_type for context fill mode distractors
  try {
    await sql`
      ALTER TABLE cards
      ADD COLUMN IF NOT EXISTS word_type VARCHAR(20)
    `;
  } catch (e) {
    log.error('db-init', 'Migration word_type failed', e);
  }

  // Migration: push_tokens table
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS push_tokens (
        token       TEXT PRIMARY KEY,
        user_id     UUID,
        platform    VARCHAR(20) DEFAULT 'web',
        created_at  TIMESTAMPTZ DEFAULT NOW(),
        updated_at  TIMESTAMPTZ DEFAULT NOW()
      )
    `;
  } catch (e) {
    log.error('db-init', 'Migration push_tokens failed', e);
  }

  // word_form для карточек (раньше клиент делал ALTER TABLE сам при каждой загрузке карточек)
  try {
    await sql`ALTER TABLE cards ADD COLUMN IF NOT EXISTS word_form VARCHAR(100)`;
  } catch (e) {
    log.error('db-init', 'Migration word_form failed', e);
  }

  // Таблицы библиотеки (раньше их создавал клиент — src/services/LibraryService.ts)
  try {
    await sql`CREATE TABLE IF NOT EXISTS library_sets (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      original_set_id UUID,
      title VARCHAR(100) NOT NULL,
      description TEXT,
      category VARCHAR(50),
      tags TEXT[],
      language_from VARCHAR(10),
      language_to VARCHAR(10),
      cards_count INTEGER DEFAULT 0,
      imports_count INTEGER DEFAULT 0,
      likes_count INTEGER DEFAULT 0,
      rating_sum INTEGER DEFAULT 0,
      rating_count INTEGER DEFAULT 0,
      status VARCHAR(20) DEFAULT 'published',
      is_featured BOOLEAN DEFAULT false,
      cover_emoji VARCHAR(10),
      published_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )`;
    await sql`CREATE TABLE IF NOT EXISTS library_cards (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      library_set_id UUID NOT NULL REFERENCES library_sets(id) ON DELETE CASCADE,
      front TEXT NOT NULL,
      back TEXT NOT NULL,
      hint TEXT,
      order_index INTEGER DEFAULT 0
    )`;
    await sql`CREATE TABLE IF NOT EXISTS library_imports (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      library_set_id UUID NOT NULL REFERENCES library_sets(id) ON DELETE CASCADE,
      imported_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      UNIQUE(user_id, library_set_id)
    )`;
    await sql`CREATE TABLE IF NOT EXISTS library_likes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      library_set_id UUID NOT NULL REFERENCES library_sets(id) ON DELETE CASCADE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      UNIQUE(user_id, library_set_id)
    )`;
    await sql`CREATE TABLE IF NOT EXISTS library_ratings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      library_set_id UUID NOT NULL REFERENCES library_sets(id) ON DELETE CASCADE,
      rating SMALLINT NOT NULL CHECK (rating >= 1 AND rating <= 5),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      UNIQUE(user_id, library_set_id)
    )`;
    await sql`CREATE TABLE IF NOT EXISTS library_reports (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      library_set_id UUID NOT NULL REFERENCES library_sets(id) ON DELETE CASCADE,
      reason VARCHAR(100),
      status VARCHAR(20) DEFAULT 'pending',
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )`;
    await sql`CREATE INDEX IF NOT EXISTS idx_library_sets_status ON library_sets(status)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_library_sets_category ON library_sets(category)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_library_sets_user_id ON library_sets(user_id)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_library_cards_set ON library_cards(library_set_id)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_library_imports_user ON library_imports(user_id)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_library_likes_user ON library_likes(user_id)`;
  } catch (e) {
    log.error('db-init', 'Migration library tables failed', e);
  }

  // Migration 020: серверный SRS — журнал ответов, поля первого выучивания, одноразовое понижение уровней
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS answers (
        id              UUID PRIMARY KEY,
        user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        card_id         UUID NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
        mode            VARCHAR(20) NOT NULL,
        correct         BOOLEAN NOT NULL,
        self_rating     SMALLINT,
        was_due         BOOLEAN NOT NULL,
        step_before     SMALLINT NOT NULL,
        step_after      SMALLINT NOT NULL,
        answered_at     TIMESTAMPTZ NOT NULL,
        received_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        time_spent_ms   INTEGER,
        rejected_reason VARCHAR(40)
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_answers_user_answered ON answers(user_id, answered_at DESC)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_answers_user_received ON answers(user_id, received_at DESC)`;
    await sql`ALTER TABLE card_progress ADD COLUMN IF NOT EXISTS first_learned_at TIMESTAMPTZ`;
    await sql`ALTER TABLE card_progress ADD COLUMN IF NOT EXISTS first_mature_at TIMESTAMPTZ`;
    await sql`ALTER TABLE card_progress ADD COLUMN IF NOT EXISTS last_answer_id UUID`;

    // Одноразовые миграции данных: строка в app_migrations = уже применено
    await sql`
      CREATE TABLE IF NOT EXISTS app_migrations (
        name       VARCHAR(100) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    // Уровни, набранные по старым правилам (шаг рос без учёта интервалов), могли быть накручены:
    // всё выше «знаю» (шаг ≥ 5) → шаг 3 и сразу к повторению. Решение от 2026-09-27, план §1.6.
    const claimed = await sql`
      INSERT INTO app_migrations (name) VALUES ('020_downgrade_legacy_levels')
      ON CONFLICT (name) DO NOTHING
      RETURNING name
    `;
    if (claimed.length > 0) {
      await sql`
        UPDATE card_progress
        SET learning_step = 3, status = 'young', next_review = NOW(), updated_at = NOW()
        WHERE learning_step >= 5
      `;
      await sql`
        UPDATE cards c SET learning_step = 3, status = 'young', next_review = NOW()
        FROM card_sets s
        WHERE s.id = c.set_id AND NOT s.is_official AND c.learning_step >= 5
      `;
    }
  } catch (e) {
    log.error('db-init', 'Migration 020_server_srs failed', e);
  }

  // Migration 021: очки и рейтинг курса (план, этап 2)
  try {
    // Срок следующего повторения назначил правильный ответ (а не ошибка) — только тогда повторение
    // вовремя даёт очки; иначе цикл «ошибся → ответил» давал бы очки бесконечно
    await sql`ALTER TABLE card_progress ADD COLUMN IF NOT EXISTS review_scheduled BOOLEAN NOT NULL DEFAULT false`;
    await sql`
      CREATE TABLE IF NOT EXISTS score_events (
        id         BIGSERIAL PRIMARY KEY,
        user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        card_id    UUID NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
        answer_id  UUID NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
        kind       VARCHAR(20) NOT NULL,
        points     SMALLINT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        UNIQUE (answer_id, kind)
      )
    `;
    // «Новое слово», «выучено», «выучено надолго» — один раз за карточку навсегда
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_score_events_once
      ON score_events (user_id, card_id, kind) WHERE kind IN ('new', 'learned', 'mature')
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_score_events_user_created ON score_events(user_id, created_at)`;
    await sql`ALTER TABLE courses ADD COLUMN IF NOT EXISTS timezone TEXT`;
    await sql`ALTER TABLE courses ADD COLUMN IF NOT EXISTS rating_enabled BOOLEAN NOT NULL DEFAULT true`;
    await sql`ALTER TABLE course_members ADD COLUMN IF NOT EXISTS hide_from_rating BOOLEAN NOT NULL DEFAULT false`;
    await sql`
      CREATE TABLE IF NOT EXISTS weekly_closures (
        course_id  UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        week_start DATE NOT NULL,
        closed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (course_id, week_start)
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS weekly_results (
        course_id  UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        week_start DATE NOT NULL,
        user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        place      SMALLINT NOT NULL,
        points     INTEGER NOT NULL,
        reward     INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (course_id, week_start, user_id)
      )
    `;
  } catch (e) {
    log.error('db-init', 'Migration 021_course_rating failed', e);
  }

  // Migration 022: триггеры повторения (план, этап 3)
  try {
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS streak_freezes INTEGER NOT NULL DEFAULT 0`;
    // Не больше одного напоминания в день
    await sql`ALTER TABLE user_stats ADD COLUMN IF NOT EXISTS last_reminder_date DATE`;
    // «Напомнить повторить» от учителя — не чаще раза в сутки на курс
    await sql`ALTER TABLE courses ADD COLUMN IF NOT EXISTS last_review_reminder_at TIMESTAMPTZ`;
    // Статистика учителя читала reviews, а ответы с этапа 1 пишутся в answers — объединяем оба журнала
    await sql`
      CREATE OR REPLACE VIEW review_log AS
        SELECT id, card_id, user_id, reviewed_at FROM reviews
        UNION ALL
        SELECT id, card_id, user_id, (answered_at AT TIME ZONE 'UTC') AS reviewed_at
        FROM answers WHERE rejected_reason IS NULL
    `;
  } catch (e) {
    log.error('db-init', 'Migration 022_review_triggers failed', e);
  }

  // Migration 023: обратная связь — «Написать нам» и окно оценки приложения (смотрится в админке)
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS app_feedback (
        id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id      UUID REFERENCES users(id) ON DELETE CASCADE,
        kind         VARCHAR(10) NOT NULL CHECK (kind IN ('message', 'rating')),
        category     VARCHAR(20),
        rating       SMALLINT CHECK (rating BETWEEN 1 AND 5),
        has_problem  BOOLEAN,
        tags         TEXT[],
        message      TEXT,
        app_version  VARCHAR(20),
        platform     VARCHAR(10),
        os_version   VARCHAR(40),
        user_role    VARCHAR(10),
        status       VARCHAR(10) NOT NULL DEFAULT 'new',
        created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_app_feedback_created ON app_feedback(created_at DESC)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_app_feedback_user_created ON app_feedback(user_id, created_at DESC)`;
  } catch (e) {
    log.error('db-init', 'Migration 023_app_feedback failed', e);
  }

  // Migration 024: книга видна ученикам — переключатель на каждую книгу (api/books.js)
  try {
    await sql`ALTER TABLE books ADD COLUMN IF NOT EXISTS student_visible BOOLEAN NOT NULL DEFAULT false`;
  } catch (e) {
    log.error('db-init', 'Migration 024_book_student_visible failed', e);
  }

  // Migration 025: контроль выхода из приложения во время живого теста (plan/done/exam_lockdown.md).
  // Только добавляем колонки с DEFAULT — старые клиенты и старые INSERT'ы не ломаются.
  try {
    await sql`ALTER TABLE test_sessions ADD COLUMN IF NOT EXISTS exit_control BOOLEAN NOT NULL DEFAULT false`;
    await sql`ALTER TABLE test_participants ADD COLUMN IF NOT EXISTS away_at TIMESTAMPTZ`;
    await sql`ALTER TABLE test_participants ADD COLUMN IF NOT EXISTS away_count INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE test_participants ADD COLUMN IF NOT EXISTS left_reason VARCHAR(20)`;
    await sql`ALTER TABLE test_participants ADD COLUMN IF NOT EXISTS client_exit_control BOOLEAN NOT NULL DEFAULT false`;
    await sql`ALTER TABLE test_participants ADD COLUMN IF NOT EXISTS rejoin_allowed BOOLEAN NOT NULL DEFAULT false`;
  } catch (e) {
    log.error('db-init', 'Migration 025_exam_exit_control failed', e);
  }

  // Migration 026: журнал push-уведомлений (plan/new/push_notifications.md, шаг 0.3). Только новая таблица.
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS push_log (
        id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id             UUID NOT NULL,
        type                TEXT NOT NULL,
        category            TEXT NOT NULL,
        variant             TEXT,
        local_date          DATE NOT NULL,
        status              TEXT NOT NULL,
        tokens              INT DEFAULT 0,
        delivered           INT DEFAULT 0,
        payload             JSONB,
        created_at          TIMESTAMPTZ DEFAULT NOW(),
        opened_at           TIMESTAMPTZ,
        lesson_started_at   TIMESTAMPTZ,
        lesson_completed_at TIMESTAMPTZ,
        slot                TEXT
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS push_log_user_date ON push_log (user_id, local_date)`;
    await sql`CREATE INDEX IF NOT EXISTS push_log_type_created ON push_log (type, created_at)`;
    await sql`CREATE INDEX IF NOT EXISTS push_log_created ON push_log (created_at)`;
    // Одна ежедневная рассылка в категории в день (шаг 2.2): резерв до отправки, повторный cron не продублирует
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS push_log_daily_once ON push_log (user_id, category, local_date, slot)
      WHERE slot IS NOT NULL AND status IN ('sending', 'sent')
    `;
  } catch (e) {
    log.error('db-init', 'Migration 026_push_log failed', e);
  }

  // Migration 027: дни недели — фильтр только для выбранных самим (план пушей, шаг 0.6)
  try {
    await sql`ALTER TABLE user_stats ADD COLUMN IF NOT EXISTS notif_days_custom BOOLEAN NOT NULL DEFAULT false`;
    await sql`ALTER TABLE user_stats ALTER COLUMN notif_days SET DEFAULT 'mon,tue,wed,thu,fri,sat,sun'`;
    await sql`ALTER TABLE user_stats ADD COLUMN IF NOT EXISTS notif_categories_off TEXT[] NOT NULL DEFAULT '{}'`;
  } catch (e) {
    log.error('db-init', 'Migration 027_notif_days_custom failed', e);
  }

  // Migration 028: разрешение на уведомления на устройстве (план пушей, шаг 1.4). NULL — неизвестно.
  try {
    await sql`ALTER TABLE push_tokens ADD COLUMN IF NOT EXISTS permission TEXT`;
  } catch (e) {
    log.error('db-init', 'Migration 028_push_token_permission failed', e);
  }

  // Migration 029: профиль привычек для пушей (план пушей, шаг 2.6). Только новая таблица.
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS user_habits (
        user_id           UUID PRIMARY KEY,
        usual_time        TIME,
        usual_days        TEXT[] NOT NULL DEFAULT '{}',
        day_type          TEXT,
        median_lesson_sec INT,
        sec_per_answer    NUMERIC,
        favorite_mode     TEXT,
        accuracy_14d      NUMERIC,
        active_days_7     INT NOT NULL DEFAULT 0,
        segment           TEXT,
        updated_at        TIMESTAMPTZ DEFAULT NOW()
      )
    `;
  } catch (e) {
    log.error('db-init', 'Migration 029_user_habits failed', e);
  }

  // Migration 030: ответы «о себе» и согласие подстраивать напоминания (план пушей, 2.7). Nullable/DEFAULT.
  try {
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS age_range TEXT`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS class_days TEXT[]`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS class_hour SMALLINT`;
    await sql`ALTER TABLE user_stats ADD COLUMN IF NOT EXISTS notif_use_habits BOOLEAN NOT NULL DEFAULT true`;
    await sql`ALTER TABLE user_stats ADD COLUMN IF NOT EXISTS notif_time_custom BOOLEAN NOT NULL DEFAULT false`;
    // Разово: время не по умолчанию (19:00) человек выбирал сам — привычки его не меняют (2.9)
    const claimedTime = await sql`
      INSERT INTO app_migrations (name) VALUES ('030_notif_time_custom_backfill')
      ON CONFLICT (name) DO NOTHING RETURNING name
    `;
    if (claimedTime.length > 0) {
      await sql`UPDATE user_stats SET notif_time_custom = true WHERE notif_hour <> 19 OR COALESCE(notif_minute, 0) <> 0`;
    }
  } catch (e) {
    log.error('db-init', 'Migration 030_about_me failed', e);
  }

  // Migration 031: расписание занятий курса (план пушей, шаг 2.8). Nullable.
  try {
    await sql`ALTER TABLE courses ADD COLUMN IF NOT EXISTS schedule JSONB`;
  } catch (e) {
    log.error('db-init', 'Migration 031_course_schedule failed', e);
  }

  // Migration 032: о каком наборе курса ученикам уже сообщили (план пушей, 3.5). Разово — все старые наборы.
  try {
    await sql`ALTER TABLE card_sets ADD COLUMN IF NOT EXISTS announced_at TIMESTAMPTZ`;
    const claimedSets = await sql`
      INSERT INTO app_migrations (name) VALUES ('032_set_announced_backfill')
      ON CONFLICT (name) DO NOTHING RETURNING name
    `;
    if (claimedSets.length > 0) {
      await sql`UPDATE card_sets SET announced_at = COALESCE(created_at, NOW()) WHERE announced_at IS NULL`;
    }
  } catch (e) {
    log.error('db-init', 'Migration 032_set_announced failed', e);
  }

  // Migration 033: дашборд пушей (план пушей, 5.1) — журнал оттока и три представления.
  // Тексты представлений — в database/migrations/033_push_views.sql (там же комментарии).
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS push_channel_events (
        id         BIGSERIAL PRIMARY KEY,
        user_id    UUID NOT NULL,
        event      TEXT NOT NULL,
        detail     TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS push_channel_events_created ON push_channel_events (created_at)`;
    await sql`
      CREATE OR REPLACE VIEW push_funnel_daily AS
      SELECT local_date, type, variant,
             COUNT(*) FILTER (WHERE status NOT IN ('dry_run', 'requeued')) AS eligible,
             COUNT(*) FILTER (WHERE status = 'sent') AS sent,
             COUNT(*) FILTER (WHERE delivered > 0) AS delivered,
             COUNT(opened_at) AS opened,
             COUNT(lesson_started_at) AS lesson_started,
             COUNT(lesson_completed_at) AS lesson_completed,
             ROUND(100.0 * COUNT(opened_at) / NULLIF(COUNT(*) FILTER (WHERE status = 'sent'), 0), 1) AS open_pct,
             ROUND(100.0 * COUNT(lesson_completed_at) / NULLIF(COUNT(opened_at), 0), 1) AS opened_to_lesson_pct
      FROM push_log
      GROUP BY local_date, type, variant
    `;
    await sql`
      CREATE OR REPLACE VIEW push_churn_weekly AS
      WITH recipients AS (
        SELECT date_trunc('week', created_at)::date AS week, COUNT(DISTINCT user_id) AS n
        FROM push_log WHERE status = 'sent' GROUP BY 1
      ),
      ev AS (
        SELECT date_trunc('week', created_at)::date AS week, event, detail, COUNT(DISTINCT user_id) AS n
        FROM push_channel_events GROUP BY 1, 2, 3
      )
      SELECT ev.week, ev.event, ev.detail, ev.n AS users, r.n AS recipients,
             ROUND(1000.0 * ev.n / NULLIF(r.n, 0), 1) AS per_1000
      FROM ev LEFT JOIN recipients r ON r.week = ev.week
    `;
    await sql`
      CREATE OR REPLACE VIEW push_holdout_retention AS
      WITH u AS (
        SELECT u.id, date_trunc('week', u.created_at)::date AS cohort_week, u.created_at::date AS reg_day,
               CASE WHEN (('x' || right(replace(u.id::text, '-', ''), 7))::bit(28)::int % 100) < 10
                    THEN 'holdout' ELSE 'push' END AS push_group
        FROM users u
        WHERE NOT COALESCE(u.teacher, false) AND NOT COALESCE(u.is_anonymous, false)
      ),
      r AS (
        SELECT u.*,
               EXISTS (SELECT 1 FROM answers a WHERE a.user_id = u.id AND a.answered_at::date = u.reg_day + 1) AS d1,
               EXISTS (SELECT 1 FROM answers a WHERE a.user_id = u.id AND a.answered_at::date BETWEEN u.reg_day + 7 AND u.reg_day + 13) AS d7,
               EXISTS (SELECT 1 FROM answers a WHERE a.user_id = u.id AND a.answered_at::date BETWEEN u.reg_day + 30 AND u.reg_day + 36) AS d30
        FROM u
      )
      SELECT cohort_week, push_group, COUNT(*) AS users,
             ROUND(100.0 * COUNT(*) FILTER (WHERE d1) / NULLIF(COUNT(*) FILTER (WHERE reg_day <= CURRENT_DATE - 2), 0), 1) AS d1_pct,
             ROUND(100.0 * COUNT(*) FILTER (WHERE d7) / NULLIF(COUNT(*) FILTER (WHERE reg_day <= CURRENT_DATE - 14), 0), 1) AS d7_pct,
             ROUND(100.0 * COUNT(*) FILTER (WHERE d30) / NULLIF(COUNT(*) FILTER (WHERE reg_day <= CURRENT_DATE - 37), 0), 1) AS d30_pct
      FROM r
      GROUP BY cohort_week, push_group
    `;
  } catch (e) {
    log.error('db-init', 'Migration 033_push_views failed', e);
  }

  // Migration 034: наборы по ссылке (plan/new/share_set.md, Share 1). Только новые таблицы.
  // Тексты и комментарии — в database/migrations/034_set_shares.sql.
  try {
    await sql`CREATE TABLE IF NOT EXISTS set_shares (
      code        VARCHAR(16) PRIMARY KEY,
      set_id      UUID NOT NULL REFERENCES card_sets(id) ON DELETE CASCADE,
      owner_id    UUID NOT NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      disabled_at TIMESTAMPTZ,
      views       INTEGER NOT NULL DEFAULT 0,
      imports     INTEGER NOT NULL DEFAULT 0
    )`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_set_shares_active_set ON set_shares(set_id) WHERE disabled_at IS NULL`;
    await sql`CREATE TABLE IF NOT EXISTS set_share_imports (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id     UUID NOT NULL,
      code        VARCHAR(16) NOT NULL REFERENCES set_shares(code) ON DELETE CASCADE,
      course_id   UUID,
      new_set_id  UUID REFERENCES card_sets(id) ON DELETE CASCADE,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_set_share_imports_place
      ON set_share_imports(user_id, code, COALESCE(course_id, '00000000-0000-0000-0000-000000000000'::uuid))`;
    await sql`CREATE INDEX IF NOT EXISTS idx_set_share_imports_user_time ON set_share_imports(user_id, created_at DESC)`;
    await sql`CREATE TABLE IF NOT EXISTS set_share_reports (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      code        VARCHAR(16) NOT NULL REFERENCES set_shares(code) ON DELETE CASCADE,
      reporter_id UUID NOT NULL,
      reason      VARCHAR(20) NOT NULL,
      comment     TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      resolved_at TIMESTAMPTZ,
      UNIQUE(code, reporter_id)
    )`;
    await sql`CREATE INDEX IF NOT EXISTS idx_set_share_reports_open ON set_share_reports(created_at) WHERE resolved_at IS NULL`;
    await sql`CREATE TABLE IF NOT EXISTS user_blocks (
      user_id         UUID NOT NULL,
      blocked_user_id UUID NOT NULL,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, blocked_user_id)
    )`;
  } catch (e) {
    log.error('db-init', 'Migration 034_set_shares failed', e);
  }

  // Migration 035: «Мои обращения» (plan/new/support_threads.md, Support 1) — переписка по обращению.
  // Тексты и комментарии — в database/migrations/035_feedback_replies.sql.
  try {
    await sql`CREATE TABLE IF NOT EXISTS app_feedback_replies (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      feedback_id UUID NOT NULL REFERENCES app_feedback(id) ON DELETE CASCADE,
      author      VARCHAR(5) NOT NULL CHECK (author IN ('user', 'admin')),
      admin_id    UUID,
      message     TEXT NOT NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
    await sql`CREATE INDEX IF NOT EXISTS idx_app_feedback_replies_thread ON app_feedback_replies(feedback_id, created_at)`;
    await sql`ALTER TABLE app_feedback ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ`;
    await sql`ALTER TABLE app_feedback ADD COLUMN IF NOT EXISTS last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`;
    await sql`ALTER TABLE app_feedback ADD COLUMN IF NOT EXISTS last_admin_reply_at TIMESTAMPTZ`;
    await sql`ALTER TABLE app_feedback ADD COLUMN IF NOT EXISTS user_seen_at TIMESTAMPTZ`;
    // Старые обращения: последнее сообщение — само обращение; «Прочитано» до 035 — без даты, ставим дату создания.
    // Повторный прогон безопасен: строки с ответами и уже проставленным read_at не трогаем.
    await sql`UPDATE app_feedback f SET last_message_at = f.created_at
      WHERE f.last_message_at <> f.created_at
        AND NOT EXISTS (SELECT 1 FROM app_feedback_replies r WHERE r.feedback_id = f.id)`;
    await sql`UPDATE app_feedback SET read_at = created_at WHERE status = 'read' AND read_at IS NULL`;
    await sql`CREATE INDEX IF NOT EXISTS idx_app_feedback_user_last ON app_feedback(user_id, last_message_at DESC)`;
  } catch (e) {
    log.error('db-init', 'Migration 035_feedback_replies failed', e);
  }

  // Migration 036: версия приложения у push-токена — пуш с новым экраном не шлём старым версиям
  // (plan/new/support_threads.md, Support 3). Старые версии её не присылают — остаётся NULL.
  try {
    await sql`ALTER TABLE push_tokens ADD COLUMN IF NOT EXISTS app_version VARCHAR(20)`;
  } catch (e) {
    log.error('db-init', 'Migration 036_push_token_version failed', e);
  }

  // Migration 037: «Что нового» (plan/new/whats_new.md, News 5) — новости окна после обновления.
  // Поля — как WhatsNewItem в src/types/whatsNew.ts; database/migrations/037_whats_new.sql.
  try {
    await sql`CREATE TABLE IF NOT EXISTS whats_new (
      id           VARCHAR(64) PRIMARY KEY,
      min_version  VARCHAR(20) NOT NULL,
      roles        TEXT[] NOT NULL DEFAULT ARRAY['student', 'teacher'],
      platforms    TEXT[] NOT NULL DEFAULT ARRAY['ios', 'android', 'web'],
      min_os       VARCHAR(10),
      priority     INTEGER NOT NULL DEFAULT 0,
      tag          VARCHAR(40) NOT NULL DEFAULT '',
      title        VARCHAR(60) NOT NULL,
      text         VARCHAR(200) NOT NULL DEFAULT '',
      art          VARCHAR(20),
      action_label VARCHAR(40),
      action_route VARCHAR(40),
      published_at DATE NOT NULL DEFAULT CURRENT_DATE,
      expires_at   DATE,
      published    BOOLEAN NOT NULL DEFAULT false,
      updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
  } catch (e) {
    log.error('db-init', 'Migration 037_whats_new failed', e);
  }

  // Migration 038: защита наборов книг (database/migrations/038_official_sets_guard.sql).
  // Триггер 018 ставился вручную и на проде его не было — 01.11.2026 SQL «удалить мои наборы без
  // курса» у админа удалил все наборы книг с карточками и прогрессом учеников. Теперь триггер
  // ставится здесь (только если его нет — без блокировки таблиц на каждом холодном старте), а у
  // наборов книг нет владельца.
  try {
    const guard = await sql`SELECT 1 FROM pg_trigger WHERE tgname = 'trg_guard_official_sets'`;
    if (guard.length === 0) {
      await sql.transaction([
        sql`
          CREATE OR REPLACE FUNCTION flashly_official_write_allowed() RETURNS boolean
          LANGUAGE sql STABLE AS $fn$
            SELECT coalesce(current_setting('flashly.official_write', true), '') = 'on'
          $fn$
        `,
        sql`
          CREATE OR REPLACE FUNCTION flashly_guard_official_sets() RETURNS trigger
          LANGUAGE plpgsql AS $fn$
          BEGIN
            IF flashly_official_write_allowed() THEN
              RETURN coalesce(NEW, OLD);
            END IF;
            IF (TG_OP IN ('UPDATE', 'DELETE') AND OLD.is_official)
               OR (TG_OP IN ('INSERT', 'UPDATE') AND NEW.is_official) THEN
              RAISE EXCEPTION 'Official set % is read-only', coalesce(NEW.id, OLD.id)
                USING ERRCODE = 'insufficient_privilege';
            END IF;
            RETURN coalesce(NEW, OLD);
          END
          $fn$
        `,
        sql`DROP TRIGGER IF EXISTS trg_guard_official_sets ON card_sets`,
        sql`
          CREATE TRIGGER trg_guard_official_sets
            BEFORE INSERT OR UPDATE OR DELETE ON card_sets
            FOR EACH ROW EXECUTE FUNCTION flashly_guard_official_sets()
        `,
        sql`
          CREATE OR REPLACE FUNCTION flashly_guard_official_cards() RETURNS trigger
          LANGUAGE plpgsql AS $fn$
          BEGIN
            IF flashly_official_write_allowed() THEN
              RETURN coalesce(NEW, OLD);
            END IF;
            IF EXISTS (
              SELECT 1 FROM card_sets cs
               WHERE cs.is_official
                 AND cs.id IN (
                   CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN OLD.set_id END,
                   CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN NEW.set_id END
                 )
            ) THEN
              RAISE EXCEPTION 'Cards of an official set are read-only'
                USING ERRCODE = 'insufficient_privilege';
            END IF;
            RETURN coalesce(NEW, OLD);
          END
          $fn$
        `,
        sql`DROP TRIGGER IF EXISTS trg_guard_official_cards ON cards`,
        sql`
          CREATE TRIGGER trg_guard_official_cards
            BEFORE INSERT OR UPDATE OR DELETE ON cards
            FOR EACH ROW EXECUTE FUNCTION flashly_guard_official_cards()
        `,
      ]);
    }
    const owned =
      await sql`SELECT 1 FROM card_sets WHERE is_official AND user_id IS NOT NULL LIMIT 1`;
    if (owned.length > 0) {
      await sql.transaction([
        sql`SET LOCAL flashly.official_write = 'on'`,
        sql`UPDATE card_sets SET user_id = NULL WHERE is_official AND user_id IS NOT NULL`,
      ]);
    }
  } catch (e) {
    log.error('db-init', 'Migration 038_official_sets_guard failed', e);
  }

  // Migration 039: тип набора (plan/new/set_kind.md, Kind 1) — 'language' | 'subject' | NULL (= язык).
  try {
    await sql`ALTER TABLE card_sets ADD COLUMN IF NOT EXISTS kind TEXT CHECK (kind IN ('language', 'subject'))`;
    await sql`ALTER TABLE library_sets ADD COLUMN IF NOT EXISTS kind TEXT CHECK (kind IN ('language', 'subject'))`;
  } catch (e) {
    log.error('db-init', 'Migration 039_set_kind failed', e);
  }

  // Migration 040: библиотека-каталог (plan/done/library_catalog.md, Catalog 1) — предметы, разделы,
  // подборки, порядок наборов, курс и копия в library_imports, юниты учебника у ученика.
  // Подробные комментарии — database/migrations/040_library_catalog.sql.
  try {
    await sql`CREATE TABLE IF NOT EXISTS library_subjects (
      id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      slug         TEXT NOT NULL UNIQUE,
      title        TEXT NOT NULL,
      subtitle     TEXT,
      icon         TEXT,
      track_label  TEXT,
      level_scale  TEXT CHECK (level_scale IN ('cefr', 'stages')),
      set_kind     TEXT NOT NULL DEFAULT 'subject' CHECK (set_kind IN ('language', 'subject')),
      position     INTEGER NOT NULL DEFAULT 0,
      is_published BOOLEAN NOT NULL DEFAULT true,
      created_at   TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at   TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )`;
    await sql`CREATE TABLE IF NOT EXISTS library_tracks (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      subject_id UUID NOT NULL REFERENCES library_subjects(id) ON DELETE CASCADE,
      key        TEXT NOT NULL,
      title      TEXT NOT NULL,
      position   INTEGER NOT NULL DEFAULT 0,
      UNIQUE (subject_id, key)
    )`;
    await sql`CREATE TABLE IF NOT EXISTS library_collections (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      subject_id  UUID NOT NULL REFERENCES library_subjects(id) ON DELETE CASCADE,
      track       TEXT,
      level       TEXT,
      title       VARCHAR(100) NOT NULL,
      description TEXT,
      icon        TEXT,
      position    INTEGER NOT NULL DEFAULT 0,
      status      VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
      created_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_library_collections_key
      ON library_collections (subject_id, COALESCE(track, ''), COALESCE(level, ''), title)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_library_collections_subject_status ON library_collections (subject_id, status)`;

    await sql`ALTER TABLE library_sets ADD COLUMN IF NOT EXISTS collection_id UUID REFERENCES library_collections(id) ON DELETE SET NULL`;
    await sql`ALTER TABLE library_sets ADD COLUMN IF NOT EXISTS position INTEGER`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_library_sets_collection_position
      ON library_sets (collection_id, position) WHERE collection_id IS NOT NULL`;

    await sql`ALTER TABLE library_imports ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES courses(id) ON DELETE CASCADE`;
    await sql`ALTER TABLE library_imports ADD COLUMN IF NOT EXISTS card_set_id UUID REFERENCES card_sets(id) ON DELETE CASCADE`;
    // Сначала новая уникальность, потом снимаем старую — защита от двойного импорта не пропадает.
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_library_imports_user_set_course
      ON library_imports (user_id, library_set_id, COALESCE(course_id, '00000000-0000-0000-0000-000000000000'::uuid))`;
    await sql`ALTER TABLE library_imports DROP CONSTRAINT IF EXISTS library_imports_user_id_library_set_id_key`;

    await sql`CREATE TABLE IF NOT EXISTS book_unit_imports (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id     UUID NOT NULL,
      unit_id     UUID NOT NULL REFERENCES book_units(id) ON DELETE CASCADE,
      card_set_id UUID REFERENCES card_sets(id) ON DELETE CASCADE,
      imported_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      UNIQUE (user_id, unit_id)
    )`;

    await sql`INSERT INTO library_subjects (slug, title, subtitle, icon, track_label, level_scale, set_kind, position) VALUES
      ('languages', 'Языки',     'Английский, немецкий, турецкий', 'globe',    'Язык',   'cefr',   'language', 1),
      ('history',   'История',   'Кыргызстан и мир',               'landmark', 'Раздел', 'stages', 'subject',  2),
      ('geography', 'География', 'Столицы, флаги, природа',        'map-pin',  NULL,     NULL,     'subject',  3),
      ('ort',       'ОРТ и НЦТ', 'Подготовка к тестам',            'clipboard-check', 'Раздел', NULL, 'subject', 4),
      ('science',   'Наука',     'Физика и химия',                 'flask-conical', NULL, NULL,   'subject',  5)
      ON CONFLICT (slug) DO NOTHING`;
    await sql`INSERT INTO library_tracks (subject_id, key, title, position)
      SELECT s.id, t.key, t.title, t.position
      FROM library_subjects s
      JOIN (VALUES
        ('history', 'kg',        'Кыргызстан', 1),
        ('history', 'world',     'Всемирная',  2),
        ('ort',     'math',      'Математика', 1),
        ('ort',     'analogies', 'Аналогии',   2),
        ('ort',     'reading',   'Чтение',     3),
        ('ort',     'grammar',   'Грамматика', 4)
      ) AS t(subject, key, title, position) ON t.subject = s.slug
      ON CONFLICT (subject_id, key) DO NOTHING`;
  } catch (e) {
    log.error('db-init', 'Migration 040_library_catalog failed', e);
  }

  // Migration 041: задания учителя (plan/done/teacher_cabinet.md, Teacher 14). Задание — снимок списка
  // слов; «сдано» — вариант Б (слово засчитано после законченной сессии). Только новые таблицы —
  // старые версии приложения их не замечают. Комментарии — database/migrations/041_homework.sql.
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS homework (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        course_id   UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        created_by  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title       TEXT NOT NULL,
        card_ids    UUID[] NOT NULL,
        kind        TEXT NOT NULL DEFAULT 'learn',
        due_at      TIMESTAMPTZ NOT NULL,
        min_score   SMALLINT,
        assign_all  BOOLEAN NOT NULL DEFAULT true,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        canceled_at TIMESTAMPTZ
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_homework_course ON homework(course_id, due_at) WHERE canceled_at IS NULL`;
    await sql`
      CREATE TABLE IF NOT EXISTS homework_assignees (
        homework_id UUID NOT NULL REFERENCES homework(id) ON DELETE CASCADE,
        user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        PRIMARY KEY (homework_id, user_id)
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_homework_assignees_user ON homework_assignees(user_id)`;
    await sql`
      CREATE TABLE IF NOT EXISTS homework_credits (
        homework_id       UUID NOT NULL REFERENCES homework(id) ON DELETE CASCADE,
        user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        card_id           UUID NOT NULL,
        credited_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        first_try_correct BOOLEAN NOT NULL,
        PRIMARY KEY (homework_id, user_id, card_id)
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_homework_credits_user ON homework_credits(user_id)`;
    await sql`
      CREATE TABLE IF NOT EXISTS homework_results (
        homework_id  UUID NOT NULL REFERENCES homework(id) ON DELETE CASCADE,
        user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        late         BOOLEAN NOT NULL,
        score        SMALLINT NOT NULL,
        diamonds     SMALLINT NOT NULL DEFAULT 0,
        PRIMARY KEY (homework_id, user_id)
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS homework_reminders (
        homework_id UUID NOT NULL REFERENCES homework(id) ON DELETE CASCADE,
        user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        sent_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (homework_id, user_id)
      )
    `;
  } catch (e) {
    log.error('db-init', 'Migration 041_homework failed', e);
  }

  // Migration 042: откуда набор (plan/done/teacher_cabinet.md, Teacher 31): manual / ai / file /
  // library / share, NULL у старых наборов. Только новая колонка — старые клиенты её не замечают.
  try {
    await sql`ALTER TABLE card_sets ADD COLUMN IF NOT EXISTS origin TEXT`;
  } catch (e) {
    log.error('db-init', 'Migration 042_set_origin failed', e);
  }

  // Migration 043: живой тест по списку слов и разминка (plan/done/teacher_cabinet.md, Teacher 34).
  // card_ids NULL — обычный тест по набору; purpose 'warmup' — разминка (в оценки не идёт).
  try {
    await sql`ALTER TABLE test_sessions ADD COLUMN IF NOT EXISTS card_ids UUID[]`;
    await sql`ALTER TABLE test_sessions ADD COLUMN IF NOT EXISTS purpose VARCHAR(10)`;
  } catch (e) {
    log.error('db-init', 'Migration 043_test_card_ids failed', e);
  }

  // Migration 044: «Напомнить» выбранным ученикам (plan/done/teacher_cabinet.md, Teacher 36) —
  // лимит «раз в 20 часов» на каждого ученика курса, а не на курс.
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS review_reminders (
        course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        user_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        sent_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (course_id, user_id)
      )
    `;
  } catch (e) {
    log.error('db-init', 'Migration 044_review_reminders failed', e);
  }

  // Migration 045: колокольчик учителя (plan/done/teacher_cabinet.md, Teacher 48) — когда запись
  // журнала уведомлений просмотрена в списке.
  try {
    await sql`ALTER TABLE push_log ADD COLUMN IF NOT EXISTS seen_at TIMESTAMPTZ`;
  } catch (e) {
    log.error('db-init', 'Migration 045_push_seen failed', e);
  }

  // Migration 046: отчёты учителя (plan/done/teacher_cabinet.md, Teacher 53). Ссылка /r/<code>
  // показывает сохранённый снимок (data); живёт до expires_at или пока учитель не отзовёт.
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS teacher_reports (
        id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        code       VARCHAR(16) NOT NULL UNIQUE,
        course_id  UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        student_id UUID REFERENCES users(id) ON DELETE CASCADE,
        kind       VARCHAR(10) NOT NULL,
        period     VARCHAR(10) NOT NULL,
        comment    TEXT NOT NULL DEFAULT '',
        data       JSONB NOT NULL,
        created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        revoked_at TIMESTAMPTZ
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_teacher_reports_creator ON teacher_reports(created_by, created_at DESC)`;
  } catch (e) {
    log.error('db-init', 'Migration 046_teacher_reports failed', e);
  }

  // Migration 047: какой день засчитан в серию и какой спасён заморозкой
  // (plan/new/streak_freeze_display.md, Freeze 1). Заполнение прошлого — строго один раз:
  // миграции повторяются при каждой новой SCHEMA_VERSION, а повтор засчитал бы по старому правилу
  // дни, которые сервер уже честно не засчитал.
  try {
    await sql`ALTER TABLE daily_activity ADD COLUMN IF NOT EXISTS streak_counted BOOLEAN NOT NULL DEFAULT false`;
    await sql`ALTER TABLE daily_activity ADD COLUMN IF NOT EXISTS frozen BOOLEAN NOT NULL DEFAULT false`;
    const done = await sql`SELECT 1 FROM app_migrations WHERE name = 'backfill_047_streak_counted'`;
    if (done.length === 0) {
      await sql`
        UPDATE daily_activity da SET streak_counted = true
        FROM user_stats us
        WHERE us.user_id = da.user_id
          AND da.streak_counted = false
          AND us.last_active_date IS NOT NULL
          AND da.local_date <= us.last_active_date
          AND (
            da.cards_studied >= 10
            OR (us.current_streak > 0 AND da.cards_studied > 0
                AND da.local_date > us.last_active_date - us.current_streak)
          )
      `;
      await sql`
        INSERT INTO app_migrations (name) VALUES ('backfill_047_streak_counted')
        ON CONFLICT (name) DO NOTHING
      `;
    }
  } catch (e) {
    log.error('db-init', 'Migration 047_streak_day_flags failed', e);
  }

  // Migration 048: стартовый набор нового ученика выдаётся один раз в жизни аккаунта
  // (plan/new/new_user_activation.md, Start 1.3). Отметка на сервере: удаление набора,
  // переустановка и второе устройство второй набор не дают.
  try {
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS starter_set_id UUID`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS starter_set_issued_at TIMESTAMPTZ`;
  } catch (e) {
    log.error('db-init', 'Migration 048_starter_set failed', e);
  }

  // Migration 049: выполненные задания «Начало пути» — по 10 алмазов один раз на задание
  // (plan/new/new_user_activation.md, Start 3.1, 3.9)
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS onboarding_tasks (
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        task VARCHAR(32) NOT NULL,
        done_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, task)
      )
    `;
  } catch (e) {
    log.error('db-init', 'Migration 049_onboarding_tasks failed', e);
  }

  // Migration 050: стартовые наборы второго и третьего изучаемого языка — по одному на язык
  // (plan/new/new_user_activation.md, Start 4.3): { язык: id набора }
  try {
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS starter_extra JSONB`;
  } catch (e) {
    log.error('db-init', 'Migration 050_starter_extra failed', e);
  }

  // Migration 051: ученик пришёл по коду учителя — его задания «Начала пути» и алмазы
  // (plan/new/new_user_activation.md, Start 7.4)
  try {
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS start_tasks_at TIMESTAMPTZ`;
  } catch (e) {
    log.error('db-init', 'Migration 051_start_tasks_at failed', e);
  }

  // Migration 052: книги учебного центра по коду — центры, коды, доступ учеников, места
  // (plan/new/center_books.md, Center 1). Тексты — как в database/migrations/052_center_books.sql
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS organizations (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name           TEXT NOT NULL,
        city           TEXT,
        logo_url       TEXT,
        greeting       TEXT,
        contact        TEXT,
        code_prefix    VARCHAR(8),
        seat_limit     INT NOT NULL DEFAULT 0 CHECK (seat_limit >= 0),
        contract_until TIMESTAMPTZ,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS organization_members (
        organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role            VARCHAR(16) NOT NULL CHECK (role IN ('owner', 'admin', 'teacher')),
        created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (organization_id, user_id)
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS idx_organization_members_user ON organization_members(user_id)
    `;
    await sql`
      ALTER TABLE books ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id)
    `;
    await sql`
      ALTER TABLE books ADD COLUMN IF NOT EXISTS org_position INT
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS idx_books_organization ON books(organization_id) WHERE organization_id IS NOT NULL
    `;
    await sql`
      ALTER TABLE courses ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS idx_courses_organization ON courses(organization_id) WHERE organization_id IS NOT NULL
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS org_codes (
        id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id   UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        code              VARCHAR(20) NOT NULL,
        label             TEXT,
        valid_from        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        valid_until       TIMESTAMPTZ NOT NULL,
        access_days       INT NOT NULL CHECK (access_days > 0),
        max_activations   INT NOT NULL CHECK (max_activations >= 0),
        activations_count INT NOT NULL DEFAULT 0,
        is_active         BOOLEAN NOT NULL DEFAULT true,
        created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_org_codes_code ON org_codes(upper(code))
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS idx_org_codes_org ON org_codes(organization_id)
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS org_code_activations (
        code_id      UUID NOT NULL REFERENCES org_codes(id) ON DELETE CASCADE,
        user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        activated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (code_id, user_id)
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS idx_org_code_activations_user ON org_code_activations(user_id)
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS org_students (
        organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        access_until    TIMESTAMPTZ NOT NULL,
        code_id         UUID REFERENCES org_codes(id) ON DELETE SET NULL,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (organization_id, user_id)
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS idx_org_students_user ON org_students(user_id)
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS user_books (
        user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        book_id         UUID NOT NULL REFERENCES books(id) ON DELETE CASCADE,
        current_unit_id UUID REFERENCES book_units(id) ON DELETE SET NULL,
        is_active       BOOLEAN NOT NULL DEFAULT false,
        updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, book_id)
      )
    `;
    await sql`
      CREATE OR REPLACE FUNCTION flashly_org_access(p_org uuid, p_user uuid) RETURNS boolean
      LANGUAGE sql STABLE AS $fn$
        SELECT EXISTS (SELECT 1 FROM users u WHERE u.id = p_user AND u.is_admin)
            OR EXISTS (
              SELECT 1 FROM organizations o
               WHERE o.id = p_org
                 AND (o.contract_until IS NULL OR o.contract_until > NOW())
                 AND (
                   EXISTS (SELECT 1 FROM org_students s
                            WHERE s.organization_id = o.id AND s.user_id = p_user AND s.access_until > NOW())
                   OR EXISTS (SELECT 1 FROM organization_members m
                               WHERE m.organization_id = o.id AND m.user_id = p_user)
                 )
            )
      $fn$
    `;
    await sql`
      CREATE OR REPLACE FUNCTION flashly_unit_access(p_unit uuid, p_user uuid) RETURNS boolean
      LANGUAGE sql STABLE AS $fn$
        SELECT COALESCE((
          SELECT b.organization_id IS NULL
              OR flashly_org_access(b.organization_id, p_user)
              OR EXISTS (
                SELECT 1 FROM course_units cu
                  JOIN courses c ON c.id = cu.course_id
                  JOIN organizations o ON o.id = c.organization_id
                 WHERE cu.unit_id = u.id AND cu.is_open
                   AND c.organization_id = b.organization_id
                   AND (o.contract_until IS NULL OR o.contract_until > NOW())
                   AND (c.user_id = p_user
                        OR EXISTS (SELECT 1 FROM course_members m WHERE m.course_id = c.id AND m.user_id = p_user))
              )
            FROM book_units u JOIN books b ON b.id = u.book_id
           WHERE u.id = p_unit
        ), true)
      $fn$
    `;
    await sql`
      CREATE OR REPLACE FUNCTION flashly_card_access(p_card uuid, p_user uuid) RETURNS boolean
      LANGUAGE sql STABLE AS $fn$
        SELECT COALESCE((
          SELECT NOT s.is_official OR s.unit_id IS NULL OR flashly_unit_access(s.unit_id, p_user)
            FROM cards c JOIN card_sets s ON s.id = c.set_id
           WHERE c.id = p_card
        ), true)
      $fn$
    `;
    await sql`
      CREATE OR REPLACE FUNCTION flashly_org_seats_used(p_org uuid) RETURNS int
      LANGUAGE sql STABLE AS $fn$
        SELECT COUNT(*)::int FROM (
          SELECT s.user_id FROM org_students s
           WHERE s.organization_id = p_org AND s.access_until > NOW()
          UNION
          SELECT m.user_id FROM course_members m JOIN courses c ON c.id = m.course_id
           WHERE c.organization_id = p_org AND m.role = 'student'
        ) seats
      $fn$
    `;
    await sql`
      CREATE OR REPLACE FUNCTION flashly_org_has_seat(p_org uuid, p_user uuid) RETURNS boolean
      LANGUAGE sql STABLE AS $fn$
        SELECT EXISTS (SELECT 1 FROM org_students s
                        WHERE s.organization_id = p_org AND s.user_id = p_user AND s.access_until > NOW())
            OR EXISTS (SELECT 1 FROM course_members m JOIN courses c ON c.id = m.course_id
                        WHERE c.organization_id = p_org AND m.user_id = p_user AND m.role = 'student')
      $fn$
    `;
    await sql`
      DROP FUNCTION IF EXISTS flashly_activate_org_code(uuid, text)
    `;
    await sql`
      CREATE OR REPLACE FUNCTION flashly_activate_org_code(p_user uuid, p_code text, p_dry_run boolean DEFAULT false)
      RETURNS TABLE (out_reason text, out_org uuid, out_until timestamptz)
      LANGUAGE plpgsql AS $fn$
      DECLARE
        c org_codes%ROWTYPE;
        o organizations%ROWTYPE;
        cur timestamptz;
        new_until timestamptz;
      BEGIN
        SELECT * INTO c FROM org_codes WHERE upper(code) = upper(btrim(p_code));
        IF NOT FOUND OR NOT c.is_active THEN
          RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::timestamptz;
          RETURN;
        END IF;

        SELECT * INTO o FROM organizations WHERE id = c.organization_id FOR UPDATE;
        SELECT * INTO c FROM org_codes WHERE id = c.id FOR UPDATE;
        SELECT s.access_until INTO cur FROM org_students s
         WHERE s.organization_id = o.id AND s.user_id = p_user;

        IF EXISTS (SELECT 1 FROM org_code_activations a WHERE a.code_id = c.id AND a.user_id = p_user) THEN
          IF cur IS NOT NULL AND cur > NOW() THEN
            RETURN QUERY SELECT 'already_active'::text, o.id, cur;
          ELSE
            RETURN QUERY SELECT 'expired'::text, NULL::uuid, NULL::timestamptz;
          END IF;
          RETURN;
        END IF;

        IF NOW() < c.valid_from OR NOW() > c.valid_until THEN
          RETURN QUERY SELECT 'expired'::text, NULL::uuid, NULL::timestamptz;
          RETURN;
        END IF;
        IF o.contract_until IS NOT NULL AND o.contract_until <= NOW() THEN
          RETURN QUERY SELECT 'contract_ended'::text, NULL::uuid, NULL::timestamptz;
          RETURN;
        END IF;
        IF c.activations_count >= c.max_activations THEN
          RETURN QUERY SELECT 'full'::text, NULL::uuid, NULL::timestamptz;
          RETURN;
        END IF;
        IF NOT flashly_org_has_seat(o.id, p_user) AND flashly_org_seats_used(o.id) >= o.seat_limit THEN
          RETURN QUERY SELECT 'full'::text, NULL::uuid, NULL::timestamptz;
          RETURN;
        END IF;

        new_until := GREATEST(COALESCE(cur, NOW()), NOW()) + make_interval(days => c.access_days);
        IF o.contract_until IS NOT NULL AND new_until > o.contract_until THEN
          new_until := o.contract_until;
        END IF;

        IF p_dry_run THEN
          RETURN QUERY SELECT 'ok'::text, o.id, new_until;
          RETURN;
        END IF;

        INSERT INTO org_code_activations (code_id, user_id) VALUES (c.id, p_user);
        UPDATE org_codes SET activations_count = activations_count + 1 WHERE id = c.id;
        INSERT INTO org_students (organization_id, user_id, access_until, code_id)
        VALUES (o.id, p_user, new_until, c.id)
        ON CONFLICT (organization_id, user_id)
        DO UPDATE SET access_until = EXCLUDED.access_until, code_id = EXCLUDED.code_id, updated_at = NOW();

        RETURN QUERY SELECT 'ok'::text, o.id, new_until;
      END
      $fn$
    `;
  } catch (e) {
    log.error('db-init', 'Migration 052_center_books failed', e);
  }

  // Migration 053: ссылка-приглашение учителей центра (plan/new/center_books.md, Center 13).
  // Тексты — как в database/migrations/053_center_teachers.sql
  try {
    await sql`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS teacher_invite VARCHAR(32)`;
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_organizations_teacher_invite
        ON organizations(teacher_invite) WHERE teacher_invite IS NOT NULL
    `;
  } catch (e) {
    log.error('db-init', 'Migration 053_center_teachers failed', e);
  }

  // Migration 054: книга центра = личный курс ученика (plan/new/center_books.md, этап 7, Center 16).
  // Курс с source_book_id — все юниты книги открыты по правилу (official-sets), без строк
  // course_books / course_units. organization_id такому курсу не ставим: это не группа центра.
  // Тексты — как в database/migrations/054_book_courses.sql
  try {
    await sql`ALTER TABLE courses ADD COLUMN IF NOT EXISTS source_book_id UUID REFERENCES books(id) ON DELETE CASCADE`;
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_courses_user_source_book
        ON courses(user_id, source_book_id) WHERE source_book_id IS NOT NULL
    `;
  } catch (e) {
    log.error('db-init', 'Migration 054_book_courses failed', e);
  }

  // Migration 055: живой экзамен (plan/new/live_exam.md, LiveExam 1). Только добавляющие
  // изменения: старый тест (engine = 1) не меняется. Тексты — как в database/migrations/055_live_exam.sql
  try {
    await sql`ALTER TABLE card_sets ADD COLUMN IF NOT EXISTS back_kind TEXT CHECK (back_kind IN ('translation', 'definition'))`;
    await sql`ALTER TABLE card_sets ADD COLUMN IF NOT EXISTS back_kind_source TEXT DEFAULT 'auto'`;
    await sql`ALTER TABLE cards ADD COLUMN IF NOT EXISTS pos_guess VARCHAR(8)`;
    await sql`ALTER TABLE cards ADD COLUMN IF NOT EXISTS gap_text TEXT`;
    await sql`ALTER TABLE cards ADD COLUMN IF NOT EXISTS gap_answer TEXT`;
    await sql`ALTER TABLE cards ADD COLUMN IF NOT EXISTS gap_kind VARCHAR(10)`;

    await sql`ALTER TABLE test_sessions ADD COLUMN IF NOT EXISTS engine SMALLINT NOT NULL DEFAULT 1`;
    await sql`ALTER TABLE test_sessions ADD COLUMN IF NOT EXISTS config JSONB`;
    await sql`ALTER TABLE test_sessions ADD COLUMN IF NOT EXISTS duration_sec INTEGER`;
    await sql`ALTER TABLE test_sessions ADD COLUMN IF NOT EXISTS paused_at TIMESTAMPTZ`;
    await sql`ALTER TABLE test_sessions ADD COLUMN IF NOT EXISTS paused_total_sec INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE test_sessions ADD COLUMN IF NOT EXISTS reveal_mode VARCHAR(12)`;
    await sql`ALTER TABLE test_sessions ADD COLUMN IF NOT EXISTS results_released_at TIMESTAMPTZ`;

    await sql`
      CREATE TABLE IF NOT EXISTS test_items (
        id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        session_id       UUID NOT NULL REFERENCES test_sessions(id) ON DELETE CASCADE,
        card_id          UUID REFERENCES cards(id) ON DELETE SET NULL,
        block_no         INTEGER NOT NULL,
        format           VARCHAR(10) NOT NULL,
        direction        VARCHAR(10),
        prompt           TEXT NOT NULL,
        answer           TEXT NOT NULL,
        options          JSONB,
        extra            JSONB,
        difficulty       VARCHAR(10),
        points           NUMERIC(6,2) NOT NULL DEFAULT 0,
        voided           BOOLEAN NOT NULL DEFAULT false,
        accepted_answers JSONB NOT NULL DEFAULT '[]'::jsonb,
        sort_key         INTEGER NOT NULL DEFAULT 0
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_test_items_session ON test_items(session_id)`;

    await sql`ALTER TABLE test_participants ADD COLUMN IF NOT EXISTS block_order JSONB`;
    await sql`ALTER TABLE test_participants ADD COLUMN IF NOT EXISTS extra_sec INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE test_participants ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ`;
    await sql`ALTER TABLE test_participants ADD COLUMN IF NOT EXISTS score_override SMALLINT`;
    await sql`ALTER TABLE test_participants ADD COLUMN IF NOT EXISTS score_comment TEXT`;
    await sql`ALTER TABLE test_participants ADD COLUMN IF NOT EXISTS retake_of UUID`;

    await sql`ALTER TABLE test_answers ADD COLUMN IF NOT EXISTS item_id UUID`;
    await sql`ALTER TABLE test_answers ADD COLUMN IF NOT EXISTS verdict VARCHAR(12)`;
    await sql`ALTER TABLE test_answers ADD COLUMN IF NOT EXISTS points NUMERIC(6,2)`;
    await sql`ALTER TABLE test_answers ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ`;

    await sql`
      CREATE TABLE IF NOT EXISTS test_score_log (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        session_id     UUID NOT NULL REFERENCES test_sessions(id) ON DELETE CASCADE,
        teacher_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        action         VARCHAR(20) NOT NULL,
        item_id        UUID,
        participant_id UUID,
        payload        JSONB,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        undone_at      TIMESTAMPTZ
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_test_score_log_session ON test_score_log(session_id)`;
  } catch (e) {
    log.error('db-init', 'Migration 055_live_exam failed', e);
  }

  // Migration 056: журнал событий экзамена (plan/new/web_cabinet.md, Web 22) — вход со старой
  // версией приложения, выход из приложения, пауза, +время, возврат. Тексты — как в
  // database/migrations/056_exam_events.sql
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS exam_events (
        id          BIGSERIAL PRIMARY KEY,
        session_id  UUID NOT NULL REFERENCES test_sessions(id) ON DELETE CASCADE,
        user_id     UUID,
        kind        VARCHAR(24) NOT NULL,
        detail      JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_exam_events_session ON exam_events(session_id, created_at DESC)`;
  } catch (e) {
    log.error('db-init', 'Migration 056_exam_events failed', e);
  }

  // Migration 057: когда экзамен/тест открыли (код выдан). По нему сервер сам закрывает лобби,
  // в которое 10 минут никто не зашёл. Nullable: старые строки — по created_at.
  // Тексты — как в database/migrations/057_test_opened_at.sql
  try {
    await sql`ALTER TABLE test_sessions ADD COLUMN IF NOT EXISTS opened_at TIMESTAMPTZ`;
  } catch (e) {
    log.error('db-init', 'Migration 057_test_opened_at failed', e);
  }

  // Migration 058: фото на карточках (plan/new/card_photos.md, Photo 1). Ключ R2 в image_url,
  // журнал загрузок для лимита, индексы для уборщика.
  // Тексты — как в database/migrations/058_card_photos.sql
  try {
    await sql`ALTER TABLE library_cards ADD COLUMN IF NOT EXISTS image_url TEXT`;
    await sql`
      CREATE TABLE IF NOT EXISTS photo_uploads (
        id BIGSERIAL PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        key TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_photo_uploads_user_time ON photo_uploads (user_id, created_at)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_cards_image_url ON cards (image_url) WHERE image_url IS NOT NULL`;
    await sql`CREATE INDEX IF NOT EXISTS idx_library_cards_image_url ON library_cards (image_url) WHERE image_url IS NOT NULL`;
  } catch (e) {
    log.error('db-init', 'Migration 058_card_photos failed', e);
  }

  // Migration 059: фото на обороте карточки (plan/new/card_editor.md, Editor 1).
  // Тексты — как в database/migrations/059_card_back_photo.sql
  try {
    await sql`ALTER TABLE cards ADD COLUMN IF NOT EXISTS back_image_url TEXT`;
    await sql`ALTER TABLE library_cards ADD COLUMN IF NOT EXISTS back_image_url TEXT`;
    await sql`CREATE INDEX IF NOT EXISTS idx_cards_back_image_url ON cards (back_image_url) WHERE back_image_url IS NOT NULL`;
    await sql`CREATE INDEX IF NOT EXISTS idx_library_cards_back_image_url ON library_cards (back_image_url) WHERE back_image_url IS NOT NULL`;
  } catch (e) {
    log.error('db-init', 'Migration 059_card_back_photo failed', e);
  }

  // Migration 060: платформа дня активности — админка, активные по Android / iPhone.
  // Пишет сервер по User-Agent (api/_platform.js); старые дни NULL. Как в 060_activity_platform.sql
  try {
    await sql`ALTER TABLE daily_activity ADD COLUMN IF NOT EXISTS platform VARCHAR(10)`;
  } catch (e) {
    log.error('db-init', 'Migration 060_activity_platform failed', e);
  }

  // Migration 061: конструктор тестов (plan/new/test_builder.md, Tests 1). Новые таблицы worksheets и
  // worksheet_attempts + nullable-колонки в homework. Комментарии — database/migrations/061_worksheets.sql.
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS worksheets (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        course_id   UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        created_by  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title       TEXT NOT NULL,
        content     JSONB NOT NULL,
        summary     JSONB,
        version     INTEGER NOT NULL DEFAULT 1,
        source      VARCHAR(10) NOT NULL DEFAULT 'manual',
        created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        deleted_at  TIMESTAMPTZ
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_worksheets_course ON worksheets(course_id, updated_at DESC) WHERE deleted_at IS NULL`;
    await sql`ALTER TABLE homework ADD COLUMN IF NOT EXISTS worksheet_id UUID REFERENCES worksheets(id) ON DELETE SET NULL`;
    await sql`ALTER TABLE homework ADD COLUMN IF NOT EXISTS worksheet_snapshot JSONB`;
    await sql`ALTER TABLE homework ADD COLUMN IF NOT EXISTS settings JSONB`;
    await sql`CREATE INDEX IF NOT EXISTS idx_homework_worksheet ON homework(worksheet_id) WHERE worksheet_id IS NOT NULL`;
    await sql`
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
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_worksheet_attempts_user ON worksheet_attempts(user_id)`;
  } catch (e) {
    log.error('db-init', 'Migration 061_worksheets failed', e);
  }

  // Migration 062: «Мои тесты» (plan/new/test_builder.md, Tests 24) — тест принадлежит учителю,
  // курс необязателен, метки. Комментарии — database/migrations/062_worksheet_library.sql.
  try {
    await sql`ALTER TABLE worksheets ALTER COLUMN course_id DROP NOT NULL`;
    await sql`ALTER TABLE worksheets ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}'`;
    await sql`CREATE INDEX IF NOT EXISTS idx_worksheets_owner ON worksheets(created_by, updated_at DESC) WHERE deleted_at IS NULL`;
  } catch (e) {
    log.error('db-init', 'Migration 062_worksheet_library failed', e);
  }

  // Migration 063: своя аватарка (plan/new/avatar.md, Avatar 1). Ключ R2 a/<uuid>.jpg; NULL — буква.
  // Комментарии — database/migrations/063_user_avatar.sql.
  try {
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_key TEXT`;
    await sql`CREATE INDEX IF NOT EXISTS idx_users_avatar_key ON users (avatar_key) WHERE avatar_key IS NOT NULL`;
  } catch (e) {
    log.error('db-init', 'Migration 063_user_avatar failed', e);
  }

  // Migration 064: счётчик прослушиваний аудио в тесте (plan/new/test_builder.md, Tests 58).
  // Комментарии — database/migrations/064_worksheet_plays.sql.
  try {
    await sql`ALTER TABLE worksheet_attempts ADD COLUMN IF NOT EXISTS plays JSONB NOT NULL DEFAULT '{}'::jsonb`;
  } catch (e) {
    log.error('db-init', 'Migration 064_worksheet_plays failed', e);
  }

  // Migration 065: код входа в тест на уроке (plan/new/test_builder.md, Tests 80).
  // Комментарии — database/migrations/065_worksheet_live_code.sql.
  try {
    await sql`ALTER TABLE homework ADD COLUMN IF NOT EXISTS live_code TEXT`;
    await sql`
      CREATE INDEX IF NOT EXISTS homework_live_code_idx ON homework (live_code)
        WHERE live_code IS NOT NULL
    `;
  } catch (e) {
    log.error('db-init', 'Migration 065_worksheet_live_code failed', e);
  }

  // Migration 066: счётчик скриншотов теста (plan/new/test_builder.md, Tests 88).
  // Комментарии — database/migrations/066_worksheet_captures.sql.
  try {
    await sql`ALTER TABLE worksheet_attempts ADD COLUMN IF NOT EXISTS captures INTEGER NOT NULL DEFAULT 0`;
  } catch (e) {
    log.error('db-init', 'Migration 066_worksheet_captures failed', e);
  }

  // Migration 067: разбор теста — один раз (plan/new/test_builder.md, Tests 89).
  // Комментарии — database/migrations/067_worksheet_review_seen.sql.
  try {
    await sql`ALTER TABLE worksheet_attempts ADD COLUMN IF NOT EXISTS review_seen_at TIMESTAMPTZ`;
  } catch (e) {
    log.error('db-init', 'Migration 067_worksheet_review_seen failed', e);
  }

  // Migration 019: daily challenge rewards (один claim на челлендж в день)
  try {
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS diamond INTEGER DEFAULT 0`;
    await sql`
      CREATE TABLE IF NOT EXISTS daily_rewards (
        user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        challenge  VARCHAR(32) NOT NULL,
        day        DATE NOT NULL,
        amount     INTEGER NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (user_id, challenge, day)
      )
    `;
  } catch (e) {
    log.error('db-init', 'Migration 019_daily_rewards failed', e);
  }

  // Migration: notif columns for user_stats
  try {
    await sql`ALTER TABLE user_stats ADD COLUMN IF NOT EXISTS notif_enabled BOOLEAN DEFAULT true`;
    await sql`ALTER TABLE user_stats ADD COLUMN IF NOT EXISTS notif_hour INTEGER DEFAULT 19`;
    await sql`ALTER TABLE user_stats ADD COLUMN IF NOT EXISTS notif_minute INTEGER DEFAULT 0`;
    await sql`ALTER TABLE user_stats ADD COLUMN IF NOT EXISTS notif_days TEXT DEFAULT 'mon,tue,wed,thu,fri'`;
    await sql`ALTER TABLE user_stats ADD COLUMN IF NOT EXISTS notif_streak BOOLEAN DEFAULT true`;
  } catch (e) {
    log.error('db-init', 'Migration notif columns failed', e);
  }

  // Migration 012: Streak events log
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS streak_events (
        id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        streak_day INTEGER NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_streak_events_user ON streak_events(user_id)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_streak_events_created ON streak_events(created_at DESC)`;
  } catch (e) {
    log.error('db-init', 'Migration 012_streak_events failed', e);
  }

  // Migration 011: Live test system
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS test_sessions (
        id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        code              VARCHAR(4) NOT NULL,
        teacher_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        set_id            UUID NOT NULL REFERENCES card_sets(id) ON DELETE CASCADE,
        course_id         UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        test_mode         VARCHAR(20) NOT NULL DEFAULT 'multiple',
        question_count    INTEGER NOT NULL,
        time_per_question INTEGER NOT NULL DEFAULT 0,
        status            VARCHAR(20) NOT NULL DEFAULT 'waiting',
        started_at        TIMESTAMPTZ,
        finished_at       TIMESTAMPTZ,
        created_at        TIMESTAMPTZ DEFAULT NOW()
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS test_participants (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        session_id      UUID NOT NULL REFERENCES test_sessions(id) ON DELETE CASCADE,
        user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        display_name    VARCHAR(255),
        question_order  JSONB,
        answer_count    INTEGER DEFAULT 0,
        correct_count   INTEGER DEFAULT 0,
        score           INTEGER DEFAULT 0,
        joined_at       TIMESTAMPTZ DEFAULT NOW(),
        finished_at     TIMESTAMPTZ,
        UNIQUE(session_id, user_id)
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS test_answers (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        participant_id  UUID NOT NULL REFERENCES test_participants(id) ON DELETE CASCADE,
        card_id         UUID NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
        chosen_answer   TEXT,
        correct_answer  TEXT NOT NULL,
        is_correct      BOOLEAN NOT NULL,
        time_spent_sec  INTEGER,
        answered_at     TIMESTAMPTZ DEFAULT NOW()
      )
    `;
    // Indexes
    await sql`CREATE INDEX IF NOT EXISTS idx_test_sessions_code ON test_sessions(code) WHERE status IN ('waiting', 'active')`;
    await sql`CREATE INDEX IF NOT EXISTS idx_test_sessions_teacher ON test_sessions(teacher_id)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_test_sessions_course ON test_sessions(course_id)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_test_participants_session ON test_participants(session_id)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_test_participants_user ON test_participants(user_id)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_test_answers_participant ON test_answers(participant_id)`;
  } catch (e) {
    log.error('db-init', 'Migration 011_live_test failed', e);
  }

  // Migration 014: UNIQUE(participant_id, card_id) на test_answers — без него можно было
  // отправлять ответ на один и тот же вопрос сколько угодно раз, задваивая счётчики и
  // используя предыдущий ответ сервера (correctAnswer) как оракул. См. database/migrations/
  // 014_test_answers_unique.sql и plan/teacher_access_fix_plan.md, пункт 35.
  try {
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_test_answers_unique_participant_card ON test_answers(participant_id, card_id)`;
  } catch (e) {
    log.error('db-init', 'Migration 014_test_answers_unique failed', e);
  }
}

/**
 * Инициализация структуры БД
 */
async function initDatabase(sql) {
  // Создание таблицы пользователей
  await sql`
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email VARCHAR(255) UNIQUE,
      display_name VARCHAR(255),
      is_anonymous BOOLEAN DEFAULT true,
      created_at TIMESTAMP DEFAULT NOW(),
      settings JSONB DEFAULT '{
        "dailyGoal": 20,
        "notifications": false,
        "theme": "light"
      }'::jsonb
    )
  `;

  // Создание таблицы наборов карточек
  await sql`
    CREATE TABLE IF NOT EXISTS card_sets (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(255) NOT NULL,
      description TEXT,
      category VARCHAR(100),
      language_from VARCHAR(10) DEFAULT 'de',
      language_to VARCHAR(10) DEFAULT 'ru',
      is_public BOOLEAN DEFAULT false,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW(),
      total_cards INTEGER DEFAULT 0,
      mastered_cards INTEGER DEFAULT 0,
      studying_cards INTEGER DEFAULT 0
    )
  `;

  // Создание таблицы карточек
  await sql`
    CREATE TABLE IF NOT EXISTS cards (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      set_id UUID REFERENCES card_sets(id) ON DELETE CASCADE,
      front TEXT NOT NULL,
      back TEXT NOT NULL,
      example TEXT,
      image_url TEXT,
      audio_url TEXT,
      created_at TIMESTAMP DEFAULT NOW(),
      
      -- Spaced Repetition System данные
      interval INTEGER DEFAULT 0,
      ease_factor DECIMAL(3,2) DEFAULT 2.5,
      repetitions INTEGER DEFAULT 0,
      next_review TIMESTAMP DEFAULT NOW(),
      last_reviewed TIMESTAMP,
      status VARCHAR(20) DEFAULT 'new'
    )
  `;

  // Создание таблицы истории повторений
  await sql`
    CREATE TABLE IF NOT EXISTS reviews (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      card_id UUID REFERENCES cards(id) ON DELETE CASCADE,
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      quality INTEGER NOT NULL,
      reviewed_at TIMESTAMP DEFAULT NOW(),
      time_spent INTEGER
    )
  `;

  // Персональный SRS-прогресс (отдельная строка на каждого пользователя по каждой карточке)
  await sql`
    CREATE TABLE IF NOT EXISTS card_progress (
      user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      card_id       UUID NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      status        VARCHAR(20) NOT NULL DEFAULT 'new',
      learning_step INT NOT NULL DEFAULT 0,
      next_review   TIMESTAMP NOT NULL DEFAULT NOW(),
      last_reviewed TIMESTAMP,
      interval      INTEGER NOT NULL DEFAULT 0,
      ease_factor   DECIMAL(3,2) NOT NULL DEFAULT 2.5,
      repetitions   INTEGER NOT NULL DEFAULT 0,
      updated_at    TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, card_id)
    )
  `;

  // Добавить поле скрытия набора от учеников
  await sql`
    ALTER TABLE card_sets
    ADD COLUMN IF NOT EXISTS is_hidden_from_students BOOLEAN NOT NULL DEFAULT false
  `;

  // Создание индексов для оптимизации
  await sql`CREATE INDEX IF NOT EXISTS idx_cards_set_id ON cards(set_id)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_cards_next_review ON cards(next_review)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_card_sets_user_id ON card_sets(user_id)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_reviews_card_id ON reviews(card_id)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_card_progress_user ON card_progress(user_id)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_card_progress_user_card ON card_progress(user_id, card_id)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_reviews_user_id ON reviews(user_id)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_reviews_user_card ON reviews(user_id, card_id)`;
  // Использует api/teacher.js: ростер курса (streak/last_active агрегаты) и аггрегаты
  // курса/наборов. Раньше создавались лениво при каждом запросе — см. database/migrations/
  // 015_teacher_aggregate_indexes.sql и план, пункт 28.
  await sql`CREATE INDEX IF NOT EXISTS idx_reviews_user_reviewed ON reviews(user_id, reviewed_at)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_card_sets_course_id ON card_sets(course_id)`;
}

export { ensureDatabaseInitialized, initDatabase };
