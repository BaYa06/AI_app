# Staging на Azure Database for PostgreSQL

Тестовая база (staging) переезжает из ветки Neon `staging` на свой сервер Azure Database for
PostgreSQL — Flexible Server `flashly-database` (студенческий тариф, регион Denmark East).
**Прод остаётся в Neon**, main и прод-базу этот план не трогает.

Шаг = коммит «Azure N». Отмечать ✅ по мере выполнения.

Уже сделано пользователем (12.12.2026): firewall Azure открыт для Vercel (адреса у Vercel не
постоянные, доступ со всех адресов, только SSL), данные staging перенесены в Azure.

---

## Почему нужен код, а не только переменная

Сервер ходит в базу через `@neondatabase/serverless` → `neon(process.env.POSTGRES_URL)`. Этот
драйвер шлёт запросы по HTTP на прокси Neon, обычный Postgres так не принимает. Поэтому:

- общий модуль `api/_sql.js` → `createSql(url)`: строка Neon (`*.neon.tech`) — `neon()` как
  сейчас; любая другая — драйвер `pg` с тем же поведением: sql`…` (ленивый запрос, ответ — массив
  строк), `sql.query(text, params)`, `sql.transaction([…])` (BEGIN/COMMIT на одном соединении);
- разбор типов у `pg` и у `neon()` общий (pg-types): bigint и numeric — строки, timestamptz и
  date — Date, json — объект. Сверено в Azure 1;
- прод (Neon) идёт по старому пути, ничего не замечает.

## Подключения

На тарифе Burstable (B1ms) встроенного PgBouncer нет, лимит около 50 соединений. Поэтому в каждом
экземпляре функции свой маленький пул (`max` 3), соединение без дела закрывается через 10 с.
Vercel Fluid запускает мало экземпляров — для staging хватает с запасом.

## Регион ⚠️

Функции Vercel сейчас в США (`iad1`, регион по умолчанию), Azure — в Дании: ~90–100 мс на каждый
запрос к базе. Для staging функции переводим в Европу: `"regions": ["arn1"]` (Стокгольм) в
`vercel.json` **только в ветке dev** (Azure 4).

**Не мержить `regions: ["arn1"]` в main**, пока прод в Neon US: прод станет медленнее. При мерже
dev → main эту строку убрать (или перенести прод в Европу отдельным решением).

---

## Azure 1 — общий модуль подключения ✅

- `api/_sql.js`: `createSql(url)`, `isNeonUrl(url)`; ветка `pg` — ленивый запрос, `query`,
  `transaction` (массив или функция), пул на экземпляр.
- Тест `api/__tests__/sql.test.js`: выбор драйвера, текст запроса из шаблона ($1…$n).
- Проверка на настоящем Postgres (локальный кластер): `scripts/check-sql-adapter.mjs` —
  типы ответа, транзакция и откат при ошибке.
- `pg` — из devDependencies в dependencies (нужен функциям Vercel).

## Azure 2 — сервер на общий модуль ✅

- 14 файлов `api/*` с `neon(process.env.POSTGRES_URL)` → `createSql()`; в `_db-init.js` убран
  лишний импорт. Прямых вызовов `neon()` в `api/` больше нет (кроме самого `_sql.js`).
- Вложенные запросы (`IN (${courseSetIdsSql(sql, id)})`, `myHomeworkSql`, `liveStreakSql` —
  ~20 мест) — модуль встраивает вложенный sql`…` и нумерует его значения дальше, как neon 1.x.
- `sql.transaction` (10 мест, все — массив sql`…`, в том числе `SET LOCAL` в 038) и `sql.query`
  (8 мест) работают через модуль без переписывания.
- Тесты `api/__tests__` проходят (моки `@neondatabase/serverless` работают: без `POSTGRES_URL`
  модуль выбирает `neon()`); скрипт проверки — на локальном Postgres и на Neon staging.

## Azure 3 — скрипты и локальная админка ✅

- `admin-server.mjs` и `scripts/rehearse-migrations.mjs` — через `createSql()` из `api/_sql.js`.
- `scripts/lib/db.ts`: Neon — WebSocket (порт 443) как раньше, любая другая база (локальная,
  Azure) — обычный `pg`.
- Staging узнаётся по хосту `ep-wild-king-ah80ir3s` (Neon) или `flashly-database` (Azure) —
  `--staging`, вкладка «Центры» локальной админки, защита в rehearse-migrations.
- После Azure 5: в `.env.staging` заменить `DATABASE_URL_UNPOOLED` на строку Azure.

## Azure 4 — регион Европа только для dev ✅

- `vercel.json`: `"regions": ["arn1"]` в ветке dev. Действует с ближайшего Preview-деплоя dev
  (функции staging — в Стокгольме; на Neon staging это пока медленнее, до Azure 5).
- Защита: локальный `.git/hooks/pre-push` не даёт запушить в main коммит, где в `vercel.json`
  есть `arn1`. Хук вне git — на другом компьютере его нет, помнить правило.
- **При мерже dev → main** убрать строку `"regions"` из `vercel.json` в коммите мержа.

## Azure 5 — переключение staging ✅ (12.12.2026)

Сделано: `POSTGRES_URL` для Preview (dev) → Azure, деплой `3229f4c` (arn1). Проверено: в логах
нет ошибок, функции в arn1 ходят в Azure; новые карточки пишутся в Azure, в Neon staging — нет.
Данные перенесены выгрузкой до переключения: 48 строк тестовой активности с Neon staging за
12.12 (3 набора, 69 карточек) в Azure не попали — решено не переносить.

Осталось по мелочи:
- в строке Azure `sslmode=require` → `sslmode=verify-full` (Vercel Preview и `.env.staging`):
  то же поведение, без предупреждения pg в логах при каждом холодном старте;
- `.env.staging`: `DATABASE_URL_UNPOOLED` → строка Azure, чтобы скрипты с `--staging` шли в Azure;
- ветку Neon `staging` не удалять, пока Azure не проработает неделю (откат).

Исходный порядок шага:

1. Vercel → Environment Variables → `POSTGRES_URL` с окружением **Preview (dev)** → строка
   Azure (`postgresql://…@flashly-database.postgres.database.azure.com:5432/<база>?sslmode=require`).
   Записи «Production and Development» (Neon) не трогать.
2. Redeploy последнего Preview-деплоя ветки dev.
3. Проверка: вход, «Изучить», ответы и серия, кабинет учителя, живой тест, админка.
   Миграции `_db-init.js` прогонятся сами при первом запросе.
4. Время ответа staging сравнить с продом (замер в логах Vercel).

## Откат

Вернуть в Vercel `POSTGRES_URL` для Preview (dev) на строку Neon `staging` → Redeploy. Код с
модулем работает с обеими базами.

---

# Часть 2. Прод на Azure (подготовка, 13.12.2026)

Шаг = коммит «AzureProd N». **Прод-базу, main и переменные Production не трогаем, пока
пользователь не скажет «переключаем».** Шаги 1–4 — только подготовка.

## Что известно о проде (Neon `flashcards_ai`, us-east-1, только чтение 13.12.2026)

- Postgres 17, база **157 МБ**, 69 таблиц, 11 функций, 5 триггеров, расширение только `plpgsql`
  → в Azure ничего включать не надо.
- Крупные таблицы: `answers` 55 МБ (182 тыс.), `cards` 22 МБ, `card_progress` 22 МБ, `reviews`
  15 МБ, `score_events` 14 МБ. Выгрузка и загрузка — минуты.
- Активность за 14 дней: в среднем 45 учеников в день, максимум 68. Самый большой живой тест — 20
  учеников. Нагрузочный прогон на 100 учеников (staging, 13.12) прошёл без ошибок.
- В базу ходит только сервер (Vercel). Приложение в базу напрямую не ходит: `POSTGRES_URL` в
  Codemagic и GitHub Actions пишется в `.env.local`, но `src/` его не читает. Переключение —
  только на стороне сервера, новая версия приложения не нужна.
- Вход — Supabase, push — Firebase: переезд их не касается.

## Решения, которые нужны от пользователя

1. **Решено (13.12.2026): один сервер `flashly-database`, две базы** — `flashly_staging` (есть) и
   `flashly` (прод, создать). Бесплатная квота — на весь сервер, второй сервер был бы платным.
   Общие на обе базы: CPU, память, 50 соединений (40 рабочих), 32 ГБ диска. Следствия:
   - соединения делим: Production `SQL_POOL_MAX=2`, Preview (dev) `SQL_POOL_MAX=1`;
   - нагрузочный скрипт (`npm run load:live`) — с `--instances=3` и не в часы живых тестов прода;
   - миграции на staging и тяжёлые выгрузки — не днём по Бишкеку;
   - для прода в Azure отдельный пользователь с правами только на базу `flashly`, для staging —
     только на `flashly_staging`: скрипт staging не сможет попасть в прод по ошибке;
   - защита скриптов по хосту перестала бы различать базы → ✅ 13.12.2026 `scripts/lib/db-target.mjs`:
     Azure `flashly` = прод, `flashly_staging` = staging, остальное — «другая»; подключено в
     `scripts/lib/db.ts`, `rehearse-migrations.mjs`, локальной админке. База `flashly` создана
     пользователем (пустая).
   - ⚠️ staging сейчас ходит под главным пользователем сервера (доступ ко всем базам) — до
     переключения завести двух отдельных пользователей.
2. **Срок подписки.** Студенческий кредит и бесплатные часы — на 12 месяцев. Записать дату
   окончания и цену после (B1ms + хранилище) в этот план.
3. **Окно переключения.** Ночь по Бишкеку, без живых тестов, ~15–20 мин, когда запись в базу
   не работает.

## AzureProd 1 — регион функций прода

- Прод-функции переезжают из `iad1` в `arn1` вместе с базой: `"regions": ["arn1"]` остаётся в
  main. Охрану в `.git/hooks/pre-push` (запрет `arn1` в main) снять в момент переключения.
- Проверить, где Supabase (каждый запрос сервера проверяет вход): если Supabase в США, из arn1
  проверка станет на ~90 мс дольше. Замерить до переключения на staging (там уже arn1).
- План VPS (`plan/new/vps_backend.md`, п. 7) рассчитан на Neon us-east-1 — при переезде VPS
  ставить в Европу.

## AzureProd 2 — соединения и защита сервера

- B1ms: 50 соединений, из них 10 служебных, PgBouncer на Burstable нет. В Vercel для Production
  поставить `SQL_POOL_MAX=2` (2 × число экземпляров). На 100 учеников staging держал до 36.
- Azure: оповещения на CPU > 80 %, «CPU Credits Remaining» < 30, активные соединения > 35,
  хранилище > 80 %.
- Резервные копии: срок хранения 7 → 35 дней (бесплатно в пределах размера диска).
- Строка подключения с `sslmode=verify-full`.

## AzureProd 3 — репетиция без прода

`npm run azure:prod -- --rehearse`: выгрузка Neon **staging** (та же схема, тот же формат Neon) →
временная база Azure `flashly_rehearsal` → сверка → база удаляется. Прод не читается вообще.
Проверяет весь путь: pg_dump 17, `--no-owner/--no-privileges`, загрузку одной транзакцией.

## AzureProd 4 — переключение: инструкция для пользователя (готово 13.12.2026)

Подготовлено:
- `scripts/azure-prod-copy.mjs` (`npm run azure:prod -- <режим>`): `--create-user`, `--check`,
  `--rehearse`, `--copy`, `--compare`, `--unfreeze`.
- ✅ Пользователь прода `flashly_app` создан: владелец базы `flashly` и схемы `public`; строка —
  в `.env.azure-prod` (в git не попадает). В `flashly_staging` он войти не может, в `flashly` —
  никто, кроме него и главного.
- ✅ `pg_dump`/`pg_restore` 17 (`brew install postgresql@17`; системный 14 не умеет выгружать 17).
- ✅ Хук pre-push больше не запрещает `arn1` в main.
- В проде и в dev одна версия схемы (`schema_060`) — после мержа миграции не запустятся.

Порядок (ночью, без живых тестов; ~15–20 мин запись не работает):

1. `npm run azure:prod -- --check` — всё ✓.
2. `npm run azure:prod -- --copy` → ввести `prod`. Скрипт сам: Neon → «только чтение»,
   выгрузка в `~/flashly-backups/` (остаётся резервной копией), загрузка в Azure одной
   транзакцией, ANALYZE, сверка строк/последовательностей/функций/триггеров/индексов.
   Если сверка не сошлась — дальше не идти, `--unfreeze`.
3. Vercel → Settings → Environment Variables:
   - `POSTGRES_URL` с окружением **Production** → значение `AZURE_PROD_URL` из `.env.azure-prod`
     (без кавычек). Запись Preview (dev, staging) не трогать.
   - добавить `SQL_POOL_MAX` = `2`, окружение Production.
4. Мерж dev → main и push (`git checkout main && git merge dev && git push`, потом обратно в
   dev). Деплой прода соберётся с новым кодом, регионом `arn1` и новой строкой.
   Вместе с Azure уедут Drawer 1–3 (боковое меню) — в веб-версию сразу.
5. Проверка прода: вход, «Изучить» + ответ, серия, учитель, живой тест, админка. В Vercel → Logs
   нет ошибок `ECONNREFUSED`/`password authentication`/`too many clients`; в Azure → Metrics
   растут соединения.
6. На следующий день: cron `close-week` (20:30 UTC) и напоминания отработали; в Neon проде
   ничего не изменилось (он заморожен).
7. Через неделю: выключить вычисления Neon прода; `.env.local` → строка Azure.

## Откат прода

- **До первой записи в Azure** — вернуть `POSTGRES_URL` Production на Neon, Redeploy,
  `npm run azure:prod -- --unfreeze`. Ничего не теряется. Код из main работает и с Neon.
- **Если сломался мерж/сборка** — старый деплой прода ещё на Neon: `--unfreeze` и вернуть
  переменную, прод работает как был.
- **После записи в Azure** — обратная выгрузка Azure → Neon (те же 157 МБ, те же шаги), иначе
  потеряются данные с момента переключения. Решение об откате — в первые часы.
