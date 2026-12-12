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
