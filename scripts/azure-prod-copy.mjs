#!/usr/bin/env node
// Переезд ПРОД-базы Neon → Azure (plan/new/azure_postgres.md, AzureProd 4).
// Данные копирует пользователь своим инструментом; скрипт готовит, проверяет и откатывает.
//
//   npm run azure:prod -- --create-user  один раз (сделано 13.12.2026): пользователь прода
//                                        flashly_app, строка → .env.azure-prod
//   npm run azure:prod -- --check        до копии, только чтение: версии, размеры, Azure пуста
//   npm run azure:prod -- --freeze       Neon прод → «только чтение» (перед копией)
//   npm run azure:prod -- --verify       после копии: строки/последовательности/функции/триггеры/
//                                        индексы совпадают с Neon, всё принадлежит flashly_app,
//                                        flashly_app может читать и писать, версия схемы
//   npm run azure:prod -- --fix-owner    если --verify нашёл чужого владельца (копировали под
//                                        главным пользователем): передать всё flashly_app
//   npm run azure:prod -- --unfreeze     откат: снять «только чтение» с Neon
//
// Neon: .env.local → DATABASE_URL_UNPOOLED (прямое соединение). Azure: .env.azure-prod →
// AZURE_PROD_URL (flashly_app@flashly). Главный пользователь Azure (для --create-user и
// --fix-owner): AZURE_URL из .env.staging. Строки проверяются scripts/lib/db-target.mjs.
//
// Заморозка: ALTER DATABASE … SET default_transaction_read_only = on + обрыв своих сессий.
// Приложение читает, запись падает с ошибкой — между копией и переключением Vercel ничего не
// потеряется. Neon остаётся замороженным и после переключения: точка отката.

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import crypto from 'node:crypto';
import { parse } from 'dotenv';
import pg from 'pg';
import { classifyDatabase, describeDbUrl, parseDbUrl } from './lib/db-target.mjs';

const MODES = ['--create-user', '--check', '--freeze', '--verify', '--fix-owner', '--unfreeze'];
const MODE = MODES.find((m) => process.argv.includes(m)) || '--check';
const PROD_ROLE = 'flashly_app';
const PROD_ENV_FILE = '.env.azure-prod';
// Версия схемы, которую ждёт код (api/_db-init.js). Другая — миграции запустятся при первом запросе.
const EXPECTED_SCHEMA = (fs
  .readFileSync('api/_db-init.js', 'utf8')
  .match(/const SCHEMA_VERSION = '([^']+)'/) || [])[1];

function fail(msg) {
  console.error(`\n✖ ${msg}`);
  process.exit(1);
}

function readEnv(file) {
  const p = path.resolve(process.cwd(), file);
  return fs.existsSync(p) ? parse(fs.readFileSync(p)) : {};
}

async function client(url) {
  // pg уже сейчас понимает require как verify-full — пишем явно, без предупреждения в выводе
  const u = new URL(url);
  if (u.searchParams.get('sslmode') === 'require') u.searchParams.set('sslmode', 'verify-full');
  const c = new pg.Client({ connectionString: u.toString(), application_name: 'azure-prod-copy' });
  await c.connect();
  return c;
}

async function confirm(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(question);
  rl.close();
  return answer.trim() === 'prod';
}

/** Главный пользователь Azure, база flashly. */
function adminUrl() {
  const url = readEnv('.env.staging').AZURE_URL;
  if (!url || !parseDbUrl(url).host.startsWith('flashly-database')) {
    fail('Нет AZURE_URL (главный пользователь Azure) в .env.staging');
  }
  const u = new URL(url);
  u.pathname = '/flashly';
  return u.toString();
}

// ─── --create-user ──────────────────────────────────────────────────────────
// flashly_app со случайным паролем, владелец базы flashly и схемы public (в Azure схема
// принадлежит azure_pg_admin). CONNECT к flashly и flashly_staging — только своим.
// Пароль не печатается — только в .env.azure-prod.

async function createUser() {
  const envPath = path.resolve(process.cwd(), PROD_ENV_FILE);
  if (fs.existsSync(envPath)) fail(`${PROD_ENV_FILE} уже есть — пользователь создан.`);
  const admin = await client(adminUrl());
  try {
    if ((await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [PROD_ROLE])).rowCount) {
      fail(`Роль ${PROD_ROLE} уже есть, а ${PROD_ENV_FILE} нет — удалите роль в Azure.`);
    }
    // base64url: буквы, цифры, - и _ — без кавычек, безопасно в URL и в SQL-литерале
    const password = `Fl7-${crypto.randomBytes(24).toString('base64url')}`;
    await admin.query(`CREATE ROLE ${PROD_ROLE} LOGIN PASSWORD '${password}'`);
    await admin.query(`GRANT ${PROD_ROLE} TO CURRENT_USER`); // чтобы главный мог отдать ей объекты
    await admin.query(`ALTER DATABASE flashly OWNER TO ${PROD_ROLE}`);
    await admin.query(`ALTER SCHEMA public OWNER TO ${PROD_ROLE}`);
    await admin.query('REVOKE ALL ON DATABASE flashly FROM PUBLIC');
    await admin.query('REVOKE CONNECT, TEMPORARY ON DATABASE flashly_staging FROM PUBLIC');

    const url = new URL(adminUrl());
    url.username = PROD_ROLE;
    url.password = password;
    url.search = '?sslmode=verify-full';
    fs.writeFileSync(
      envPath,
      `# Прод Azure (plan/new/azure_postgres.md). Это же значение — POSTGRES_URL Production в Vercel.\nAZURE_PROD_URL='${url.toString()}'\n`,
      { mode: 0o600 }
    );
    console.log(`✓ ${PROD_ROLE} создан, строка в ${PROD_ENV_FILE} (пароль не выводится).`);
  } finally {
    await admin.end();
  }
}

// ─── строки Neon и Azure ────────────────────────────────────────────────────

function sourceUrl() {
  const local = readEnv('.env.local');
  const url = local.DATABASE_URL_UNPOOLED || local.POSTGRES_URL_NON_POOLING;
  if (!url) fail('.env.local: нет DATABASE_URL_UNPOOLED (прямая строка Neon прода).');
  if (classifyDatabase(url) !== 'prod' || !parseDbUrl(url).host.endsWith('.neon.tech')) {
    fail(`Это не Neon-прод: ${describeDbUrl(url)}`);
  }
  if (parseDbUrl(url).host.includes('-pooler')) {
    fail('Строка Neon через pooler — нужна прямая (DATABASE_URL_UNPOOLED).');
  }
  return url;
}

function targetUrl() {
  const url = readEnv(PROD_ENV_FILE).AZURE_PROD_URL;
  if (!url) fail(`Нет ${PROD_ENV_FILE} — сначала --create-user.`);
  if (classifyDatabase(url) !== 'prod' || !parseDbUrl(url).host.startsWith('flashly-database')) {
    fail(`Это не прод-база Azure (flashly-database/flashly): ${describeDbUrl(url)}`);
  }
  return url;
}

// ─── сведения и сверка ──────────────────────────────────────────────────────

async function info(c) {
  const meta = (
    await c.query(`
    SELECT current_setting('server_version') AS version,
           pg_size_pretty(pg_database_size(current_database())) AS size,
           current_setting('default_transaction_read_only') AS read_only,
           (SELECT count(*) FROM pg_tables WHERE schemaname = 'public')::int AS tables`)
  ).rows[0];
  let schema = null;
  if (meta.tables > 0) {
    try {
      schema =
        (await c.query('SELECT name FROM app_migrations ORDER BY name DESC LIMIT 1')).rows[0]
          ?.name ?? null;
    } catch {
      schema = null;
    }
  }
  return { ...meta, schema };
}

async function snapshot(c) {
  const tables = (
    await c.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1")
  ).rows.map((r) => r.tablename);
  const rows = {};
  for (const t of tables) {
    rows[t] = Number(
      (await c.query(`SELECT count(*) AS n FROM public."${t.replace(/"/g, '""')}"`)).rows[0].n
    );
  }
  const seqs = Object.fromEntries(
    (
      await c.query(
        "SELECT sequencename AS name, last_value FROM pg_sequences WHERE schemaname = 'public'"
      )
    ).rows.map((r) => [r.name, r.last_value == null ? null : String(r.last_value)])
  );
  const objects = (
    await c.query(`
      SELECT
        (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public')::int AS functions,
        (SELECT count(*) FROM pg_trigger t JOIN pg_class r ON r.oid = t.tgrelid
           JOIN pg_namespace n ON n.oid = r.relnamespace
          WHERE n.nspname = 'public' AND NOT t.tgisinternal)::int AS triggers,
        (SELECT count(*) FROM pg_indexes WHERE schemaname = 'public')::int AS indexes,
        (SELECT count(*) FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
          WHERE n.nspname = 'public' AND c.contype = 'f')::int AS foreign_keys,
        (SELECT count(*) FROM pg_views WHERE schemaname = 'public')::int AS views`)
  ).rows[0];
  return { rows, seqs, objects };
}

/** Объекты схемы public, у которых владелец не flashly_app (и сама схема). */
async function foreignOwned(c) {
  return (
    await c.query(
      `
      SELECT 'схема' AS kind, nspname AS name, pg_get_userbyid(nspowner) AS owner
        FROM pg_namespace WHERE nspname = 'public' AND pg_get_userbyid(nspowner) <> $1
      UNION ALL
      SELECT CASE c.relkind WHEN 'r' THEN 'таблица' WHEN 'p' THEN 'таблица' WHEN 'v' THEN 'view'
                            WHEN 'm' THEN 'matview' WHEN 'S' THEN 'последовательность' ELSE c.relkind::text END,
             c.relname, pg_get_userbyid(c.relowner)
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m','S')
         AND pg_get_userbyid(c.relowner) <> $1
      UNION ALL
      SELECT 'функция', p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
             pg_get_userbyid(p.proowner)
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND pg_get_userbyid(p.proowner) <> $1
      UNION ALL
      SELECT 'тип', t.typname, pg_get_userbyid(t.typowner)
        FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
       WHERE n.nspname = 'public' AND t.typtype IN ('e','d','c')
         AND NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = t.typrelid AND c.relkind <> 'c')
         AND pg_get_userbyid(t.typowner) <> $1`,
      [PROD_ROLE]
    )
  ).rows;
}

// ─── режимы ─────────────────────────────────────────────────────────────────

async function check() {
  const s = await client(sourceUrl());
  const t = await client(targetUrl());
  try {
    const [si, ti] = await Promise.all([info(s), info(t)]);
    console.log(`Neon  (откуда): ${describeDbUrl(sourceUrl())}`);
    console.log(
      `   Postgres ${si.version}, ${si.size}, таблиц ${si.tables}, схема ${si.schema}, только чтение: ${si.read_only}`
    );
    console.log(`Azure (куда):   ${describeDbUrl(targetUrl())}`);
    console.log(
      `   Postgres ${ti.version}, ${ti.size}, таблиц ${ti.tables}, схема ${ti.schema ?? '—'}`
    );
    const same = si.version.split(' ')[0] === ti.version.split(' ')[0];
    console.log(`\nВерсии Postgres совпадают: ${same ? 'да ✓' : 'нет ✖'}`);
    console.log(
      `Схема прода = схема кода (${EXPECTED_SCHEMA}): ${si.schema === EXPECTED_SCHEMA ? 'да ✓' : `нет (${si.schema}) — после мержа запустятся миграции`}`
    );
    console.log(
      `Azure пуста: ${ti.tables === 0 ? 'да ✓' : `нет — ${ti.tables} таблиц (уже скопировано? тогда --verify)`}`
    );
    console.log('\nНичего не изменено.');
  } finally {
    await s.end();
    await t.end();
  }
}

async function setFrozen(on) {
  const url = sourceUrl();
  const c = await client(url);
  try {
    const db = (await c.query('SELECT current_database() AS db')).rows[0].db;
    const ident = `"${db.replace(/"/g, '""')}"`;
    // В замороженной базе сама команда снятия — «запись»: разрешаем запись этой сессии.
    await c.query('SET default_transaction_read_only = off');
    await c.query(
      on
        ? `ALTER DATABASE ${ident} SET default_transaction_read_only = on`
        : `ALTER DATABASE ${ident} RESET default_transaction_read_only`
    );
    if (on) {
      // Открытые сессии (pooler, HTTP-прокси Neon) настройку не увидят — обрываем,
      // переподключатся уже «только чтение».
      const r = await c.query(
        `SELECT count(*) FILTER (WHERE pg_terminate_backend(pid)) AS killed, count(*) AS total
           FROM pg_stat_activity
          WHERE datname = current_database() AND pid <> pg_backend_pid()
            AND backend_type = 'client backend' AND usename = current_user`
      );
      console.log(`  оборвано сессий: ${r.rows[0].killed} из ${r.rows[0].total}`);
    }
  } finally {
    await c.end();
  }
  const probe = await client(url);
  try {
    const ro = (await probe.query('SHOW default_transaction_read_only')).rows[0]
      .default_transaction_read_only;
    if (on) {
      if (ro !== 'on') fail('Neon не перешёл в «только чтение».');
      try {
        await probe.query('CREATE TEMP TABLE __ro_probe (x int)');
        fail('Запись в Neon всё ещё проходит.');
      } catch (e) {
        if (e.code !== '25006') throw e; // read_only_sql_transaction — то, что нужно
      }
    } else if (ro !== 'off') {
      fail('Neon всё ещё «только чтение».');
    }
    console.log(`✓ Neon прод: только чтение = ${ro}`);
  } finally {
    await probe.end();
  }
}

async function verify() {
  const s = await client(sourceUrl());
  const t = await client(targetUrl());
  const problems = [];
  try {
    const [si, ti] = await Promise.all([info(s), info(t)]);
    if (si.read_only !== 'on') {
      console.log('⚠️  Neon не заморожен — записи после копии в Azure не попадут (--freeze).');
    }
    if (ti.tables === 0) fail('В Azure flashly нет таблиц — копия ещё не сделана.');

    // 0. Владельцы — первым делом: с чужим владельцем flashly_app не прочтёт даже count(*)
    const foreignFirst = await foreignOwned(t);
    if (foreignFirst.length) {
      console.log(
        `✖ ${foreignFirst.length} объектов принадлежат не ${PROD_ROLE} (например ${foreignFirst
          .slice(0, 3)
          .map((o) => `${o.kind} ${o.name} — ${o.owner}`)
          .join('; ')}).\n  Копировали под главным пользователем — это нормально, исправит:\n` +
          '  npm run azure:prod -- --fix-owner   и снова --verify'
      );
      process.exitCode = 1;
      return;
    }

    const [a, b] = await Promise.all([snapshot(s), snapshot(t)]);
    let total = 0;
    for (const name of [...new Set([...Object.keys(a.rows), ...Object.keys(b.rows)])].sort()) {
      if (!(name in b.rows)) problems.push(`таблицы нет в Azure: ${name}`);
      else if (!(name in a.rows)) problems.push(`лишняя таблица в Azure: ${name}`);
      else if (a.rows[name] !== b.rows[name]) {
        problems.push(`${name}: Neon ${a.rows[name]} строк ≠ Azure ${b.rows[name]}`);
      }
      total += a.rows[name] || 0;
    }
    // Последовательность в Azure может быть впереди (не страшно), отставать — нельзя:
    // новые строки получат уже занятые id.
    for (const [name, v] of Object.entries(a.seqs)) {
      const w = b.seqs[name];
      if (w === undefined) problems.push(`последовательности нет в Azure: ${name}`);
      else if (v !== null && (w === null || BigInt(w) < BigInt(v))) {
        problems.push(`последовательность ${name}: Neon ${v}, Azure ${w} — отстаёт`);
      }
    }
    for (const k of Object.keys(a.objects)) {
      if (a.objects[k] !== b.objects[k]) {
        problems.push(`${k}: Neon ${a.objects[k]} ≠ Azure ${b.objects[k]}`);
      }
    }
    console.log(
      `Данные: ${Object.keys(a.rows).length} таблиц, ${total} строк, ${Object.keys(a.seqs).length} последовательностей; ` +
        Object.entries(a.objects)
          .map(([k, v]) => `${k} ${v}`)
          .join(', ')
    );

    // 2. Схема кода
    if (ti.schema !== EXPECTED_SCHEMA) {
      problems.push(`версия схемы в Azure ${ti.schema}, код ждёт ${EXPECTED_SCHEMA}`);
    }

    // 3. Владельцы
    const foreign = await foreignOwned(t);
    if (foreign.length) {
      problems.push(
        `${foreign.length} объектов принадлежат не ${PROD_ROLE} (например ${foreign
          .slice(0, 3)
          .map((o) => `${o.kind} ${o.name} — ${o.owner}`)
          .join('; ')}) → npm run azure:prod -- --fix-owner`
      );
    }

    // 4. flashly_app может писать (в транзакции с откатом — ничего не остаётся)
    try {
      await t.query('BEGIN');
      await t.query(
        "INSERT INTO app_migrations (name) VALUES ('__azure_probe') ON CONFLICT (name) DO NOTHING"
      );
      await t.query("DELETE FROM app_migrations WHERE name = '__azure_probe'");
      await t.query('CREATE TABLE __azure_probe (x int)'); // миграциям нужен CREATE
      await t.query('ROLLBACK');
    } catch (e) {
      await t.query('ROLLBACK').catch(() => {});
      problems.push(`${PROD_ROLE} не может писать: ${e.message}`);
    }
  } finally {
    await s.end();
    await t.end();
  }

  if (problems.length) {
    console.log(`\n✖ Не готово (${problems.length}):`);
    for (const p of problems.slice(0, 40)) console.log(`  - ${p}`);
    console.log('\nVercel НЕ переключать.');
    process.exitCode = 1;
    return;
  }
  console.log(`
✓ Azure готова к проду: данные совпадают с Neon, всё принадлежит ${PROD_ROLE}, запись работает,
  схема ${EXPECTED_SCHEMA}.

Дальше (plan/new/azure_postgres.md, AzureProd 4):
  1. Vercel → Environment Variables, окружение Production:
     APP_DATABASE_URL = значение AZURE_PROD_URL из ${PROD_ENV_FILE} (без кавычек); SQL_POOL_MAX = 2
     (POSTGRES_URL — от интеграции Neon, не трогать)
  2. Мерж dev → main и push.`);
}

async function fixOwner() {
  targetUrl(); // убедиться, что прод-строка есть и верная
  const admin = await client(adminUrl());
  try {
    const before = await foreignOwned(admin);
    if (!before.length) {
      console.log(`Всё уже принадлежит ${PROD_ROLE}.`);
      return;
    }
    console.log(`Чужой владелец у ${before.length} объектов — передаю ${PROD_ROLE}…`);
    await admin.query('BEGIN');
    await admin.query(`GRANT ${PROD_ROLE} TO CURRENT_USER`).catch(() => {});
    await admin.query(`ALTER SCHEMA public OWNER TO ${PROD_ROLE}`);
    // Таблицы, view — ALTER TABLE; их последовательности (serial/identity) переходят вместе с ними.
    const rels = (
      await admin.query(
        `SELECT c.relname, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m')
            AND pg_get_userbyid(c.relowner) <> $1`,
        [PROD_ROLE]
      )
    ).rows;
    for (const r of rels) {
      const kw = r.relkind === 'v' ? 'VIEW' : r.relkind === 'm' ? 'MATERIALIZED VIEW' : 'TABLE';
      await admin.query(`ALTER ${kw} public."${r.relname}" OWNER TO ${PROD_ROLE}`);
    }
    // Оставшиеся (самостоятельные) последовательности
    const seqs = (
      await admin.query(
        `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relkind = 'S' AND pg_get_userbyid(c.relowner) <> $1`,
        [PROD_ROLE]
      )
    ).rows;
    for (const r of seqs) {
      await admin.query(`ALTER SEQUENCE public."${r.relname}" OWNER TO ${PROD_ROLE}`);
    }
    const funcs = (
      await admin.query(
        `SELECT p.oid::regprocedure::text AS sig, p.prokind FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public' AND pg_get_userbyid(p.proowner) <> $1`,
        [PROD_ROLE]
      )
    ).rows;
    for (const f of funcs) {
      const kw = f.prokind === 'p' ? 'PROCEDURE' : f.prokind === 'a' ? 'AGGREGATE' : 'FUNCTION';
      await admin.query(`ALTER ${kw} ${f.sig} OWNER TO ${PROD_ROLE}`);
    }
    const types = (
      await admin.query(
        `SELECT format('%I.%I', n.nspname, t.typname) AS name FROM pg_type t
           JOIN pg_namespace n ON n.oid = t.typnamespace
          WHERE n.nspname = 'public' AND t.typtype IN ('e','d')
            AND pg_get_userbyid(t.typowner) <> $1`,
        [PROD_ROLE]
      )
    ).rows;
    for (const t of types) await admin.query(`ALTER TYPE ${t.name} OWNER TO ${PROD_ROLE}`);
    await admin.query('COMMIT');
    const after = await foreignOwned(admin);
    if (after.length) {
      fail(
        `Осталось ${after.length}: ${after
          .slice(0, 5)
          .map((o) => `${o.kind} ${o.name}`)
          .join('; ')}`
      );
    }
    console.log(`✓ Всё в схеме public принадлежит ${PROD_ROLE}. Теперь снова --verify.`);
  } catch (e) {
    await admin.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    await admin.end();
  }
}

async function main() {
  console.log(`Режим: ${MODE}\n`);
  if (MODE === '--create-user') return createUser();
  if (MODE === '--check') return check();
  if (MODE === '--verify') return verify();
  if (MODE === '--fix-owner') return fixOwner();
  if (MODE === '--freeze') {
    if (!(await confirm('Перевести РАБОЧУЮ базу Neon в «только чтение»? Напишите prod: '))) {
      console.log('Отменено.');
      return;
    }
    await setFrozen(true);
    console.log('Запись в приложении не работает до переключения Vercel. Теперь копируйте данные.');
    return;
  }
  if (MODE === '--unfreeze') {
    if (!(await confirm('Снять «только чтение» с РАБОЧЕЙ базы Neon? Напишите prod: '))) return;
    await setFrozen(false);
    console.log('Neon снова принимает запись.');
  }
}

main().catch((e) => fail(e.message || String(e)));
