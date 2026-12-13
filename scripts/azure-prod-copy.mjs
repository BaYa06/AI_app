#!/usr/bin/env node
// Перенос ПРОД-базы Neon → Azure (plan/new/azure_postgres.md, AzureProd 4).
//
//   npm run azure:prod -- --create-user  один раз: пользователь прода flashly_app (владелец базы
//                                      flashly, случайный пароль) → строка в .env.azure-prod
//   npm run azure:prod -- --check      только чтение: версии, размеры, пуста ли база Azure, инструменты
//   npm run azure:prod -- --copy       заморозить Neon → pg_dump → pg_restore в Azure → сверка
//   npm run azure:prod -- --compare    только сверка числа строк (после --copy, можно повторять)
//   npm run azure:prod -- --unfreeze   откат: снять «только чтение» с Neon
//   npm run azure:prod -- --rehearse   репетиция без прода: Neon staging → временная база Azure
//                                      flashly_rehearsal (создаётся и удаляется сама)
//
// Откуда: .env.local → DATABASE_URL_UNPOOLED (Neon прод, прямое соединение, не pooler).
// Куда:   .env.azure-prod → AZURE_PROD_URL (Azure flashly-database, база flashly).
// Обе строки проверяются (scripts/lib/db-target.mjs): источник — прод в Neon, цель — прод в Azure.
//
// Заморозка: ALTER DATABASE … SET default_transaction_read_only = on + обрыв чужих сессий.
// Приложение читает, но запись падает с ошибкой, пока не переключите Vercel. Так ничего не
// теряется между выгрузкой и переключением. Снять — --unfreeze.
//
// Выгрузка остаётся резервной копией: ~/flashly-backups/prod-<время>.dump

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import readline from 'node:readline/promises';
import crypto from 'node:crypto';
import { parse } from 'dotenv';
import pg from 'pg';
import { classifyDatabase, describeDbUrl, parseDbUrl } from './lib/db-target.mjs';

const MODE =
  ['--check', '--copy', '--compare', '--unfreeze', '--rehearse', '--create-user'].find((m) =>
    process.argv.includes(m)
  ) || '--check';

// ─── --create-user: пользователь прода в Azure (до всех проверок строк) ─────────
// Подключается главным пользователем сервера (AZURE_URL из .env.staging), создаёт flashly_app
// со случайным паролем, отдаёт ему базу flashly (схема public у PG 15+ — владельца базы),
// закрывает CONNECT к flashly и flashly_staging для остальных. Пароль не печатается — только в .env.azure-prod.
const PROD_ROLE = 'flashly_app';
const PROD_ENV_FILE = '.env.azure-prod';
if (MODE === '--create-user') {
  const envPath = path.resolve(process.cwd(), PROD_ENV_FILE);
  if (fs.existsSync(envPath)) {
    console.error(
      `✖ ${PROD_ENV_FILE} уже есть — пользователь, видимо, создан. Удалите файл, если нужно заново.`
    );
    process.exit(1);
  }
  const adminUrl = parse(
    fs.existsSync('.env.staging') ? fs.readFileSync('.env.staging') : ''
  ).AZURE_URL;
  if (!adminUrl || !new URL(adminUrl).hostname.startsWith('flashly-database')) {
    console.error('✖ Нет AZURE_URL (главный пользователь Azure) в .env.staging');
    process.exit(1);
  }
  const u = new URL(adminUrl);
  u.pathname = '/flashly';
  const admin = new pg.Client({ connectionString: u.toString() });
  await admin.connect();
  try {
    const exists = (await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [PROD_ROLE]))
      .rowCount;
    if (exists) {
      console.error(
        `✖ Роль ${PROD_ROLE} уже есть, а ${PROD_ENV_FILE} нет. Удалите роль в Azure или задайте пароль вручную.`
      );
      process.exit(1);
    }
    const tables = (
      await admin.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'public'")
    ).rows[0].n;
    if (tables > 0) {
      console.error(`✖ В базе flashly уже ${tables} таблиц — пользователя создают до копирования.`);
      process.exit(1);
    }
    // base64url: буквы, цифры, - и _ — без кавычек, безопасно в строке URL и в SQL-литерале
    const password = `Fl7-${crypto.randomBytes(24).toString('base64url')}`;
    await admin.query(`CREATE ROLE ${PROD_ROLE} LOGIN PASSWORD '${password}'`);
    await admin.query(`GRANT ${PROD_ROLE} TO CURRENT_USER`); // чтобы главный мог отдать ей базу
    await admin.query(`ALTER DATABASE flashly OWNER TO ${PROD_ROLE}`);
    // В Azure схема public принадлежит azure_pg_admin — без этого flashly_app не создаст таблиц
    await admin.query(`ALTER SCHEMA public OWNER TO ${PROD_ROLE}`);
    await admin.query('REVOKE ALL ON DATABASE flashly FROM PUBLIC');
    // и в staging чужие не входят (владелец staging — главный пользователь, он не теряет доступ)
    await admin.query('REVOKE CONNECT, TEMPORARY ON DATABASE flashly_staging FROM PUBLIC');
    await admin.query(`GRANT CONNECT, TEMPORARY ON DATABASE flashly TO ${PROD_ROLE}`);

    const url = new URL(adminUrl);
    url.username = PROD_ROLE;
    url.password = password;
    url.pathname = '/flashly';
    url.search = '?sslmode=verify-full';
    fs.writeFileSync(
      envPath,
      `# Прод Azure (plan/new/azure_postgres.md). Это же значение — POSTGRES_URL Production в Vercel.\nAZURE_PROD_URL='${url.toString()}'\n`,
      { mode: 0o600 }
    );

    // Проверка: новый пользователь входит, владеет базой и может создавать таблицы
    const check = new pg.Client({ connectionString: url.toString() });
    await check.connect();
    const r = await check.query(`SELECT current_user AS who, current_database() AS db,
      has_schema_privilege('public', 'CREATE') AS can_create,
      (SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = current_database()) AS owner`);
    await check.end();
    console.log(
      `✓ ${PROD_ROLE} создан: вход ${r.rows[0].who}@${r.rows[0].db}, владелец базы ${r.rows[0].owner}, CREATE в public: ${r.rows[0].can_create}`
    );
    console.log(`✓ Строка записана в ${PROD_ENV_FILE} (пароль не выводится).`);
  } finally {
    await admin.end();
  }
  process.exit(0);
}
const NO_FREEZE = process.argv.includes('--no-freeze');
const PG_BIN_CANDIDATES = [
  process.env.PG17_BIN,
  '/usr/local/opt/postgresql@17/bin',
  '/opt/homebrew/opt/postgresql@17/bin',
].filter(Boolean);
const BACKUP_DIR = path.join(os.homedir(), 'flashly-backups');

function fail(msg) {
  console.error(`\n✖ ${msg}`);
  process.exit(1);
}

function readEnv(file) {
  const p = path.resolve(process.cwd(), file);
  if (!fs.existsSync(p)) return {};
  return parse(fs.readFileSync(p));
}

// ─── строки подключения ─────────────────────────────────────────────────────

const REHEARSE = MODE === '--rehearse';
const REHEARSAL_DB = 'flashly_rehearsal';
let SOURCE;
let TARGET;
let REHEARSAL_ADMIN; // строка Azure на служебную базу postgres — создать/удалить flashly_rehearsal

if (REHEARSE) {
  const st = readEnv('.env.staging');
  SOURCE = st.DATABASE_URL_UNPOOLED;
  if (
    !SOURCE ||
    classifyDatabase(SOURCE) !== 'staging' ||
    !parseDbUrl(SOURCE).host.endsWith('.neon.tech')
  ) {
    fail(
      `Репетиция: DATABASE_URL_UNPOOLED в .env.staging — не Neon staging (${describeDbUrl(SOURCE)})`
    );
  }
  if (!st.AZURE_URL || !parseDbUrl(st.AZURE_URL).host.startsWith('flashly-database')) {
    fail('Репетиция: нет AZURE_URL (Azure) в .env.staging');
  }
  const t = new URL(st.AZURE_URL);
  t.pathname = `/${REHEARSAL_DB}`;
  TARGET = t.toString();
  t.pathname = '/postgres';
  REHEARSAL_ADMIN = t.toString();
} else {
  const local = readEnv('.env.local');
  SOURCE = local.DATABASE_URL_UNPOOLED || local.POSTGRES_URL_NON_POOLING;
  TARGET = readEnv('.env.azure-prod').AZURE_PROD_URL;
}

if (REHEARSE) {
  // проверено выше
} else if (!SOURCE) fail('.env.local: нет DATABASE_URL_UNPOOLED (прямая строка Neon прода).');
else if (classifyDatabase(SOURCE) !== 'prod' || !parseDbUrl(SOURCE).host.endsWith('.neon.tech')) {
  fail(`Источник не Neon-прод: ${describeDbUrl(SOURCE)}`);
}
if (parseDbUrl(SOURCE).host.includes('-pooler')) {
  fail('Источник — pooler Neon. Нужна прямая строка (DATABASE_URL_UNPOOLED, без -pooler).');
}
if (REHEARSE) {
  if (classifyDatabase(TARGET) !== 'other')
    fail(`Репетиция пишет только во временную базу: ${describeDbUrl(TARGET)}`);
} else if (!TARGET) {
  fail(
    'Нет .env.azure-prod с AZURE_PROD_URL. Создайте файл одной строкой:\n' +
      "  AZURE_PROD_URL='postgresql://flashly_app:<пароль>@flashly-database.postgres.database.azure.com:5432/flashly?sslmode=verify-full'"
  );
}
if (
  !REHEARSE &&
  (classifyDatabase(TARGET) !== 'prod' || !parseDbUrl(TARGET).host.startsWith('flashly-database'))
) {
  fail(`Цель не прод-база Azure (flashly-database/flashly): ${describeDbUrl(TARGET)}`);
}

/** libpq (pg_dump/pg_restore) не знает системных сертификатов без sslrootcert — шифруем без проверки. */
function forLibpq(url) {
  const u = new URL(url);
  if (u.searchParams.get('sslmode') === 'verify-full') u.searchParams.set('sslmode', 'require');
  if (!u.searchParams.get('sslmode')) u.searchParams.set('sslmode', 'require');
  return u.toString();
}

async function client(url) {
  const c = new pg.Client({ connectionString: url, application_name: 'azure-prod-copy' });
  await c.connect();
  return c;
}

function findPgBin() {
  for (const dir of PG_BIN_CANDIDATES) {
    const bin = path.join(dir, 'pg_dump');
    if (!fs.existsSync(bin)) continue;
    const v = spawnSync(bin, ['--version'], { encoding: 'utf8' }).stdout || '';
    if (/\b17\./.test(v)) return dir;
  }
  return null;
}

// ─── сведения о базе ────────────────────────────────────────────────────────

async function info(c) {
  const q = async (text) => (await c.query(text)).rows;
  const [meta] = await q(`
    SELECT current_setting('server_version') AS version,
           current_database() AS db,
           current_user AS "user",
           pg_size_pretty(pg_database_size(current_database())) AS size,
           current_setting('default_transaction_read_only') AS read_only,
           (SELECT count(*) FROM information_schema.tables
             WHERE table_schema = 'public' AND table_type = 'BASE TABLE')::int AS tables`);
  let schema = null;
  if (meta.tables > 0) {
    try {
      const r = await q('SELECT name FROM app_migrations ORDER BY name DESC LIMIT 1');
      schema = r[0]?.name ?? null;
    } catch {
      schema = null;
    }
  }
  return { ...meta, schema };
}

async function counts(c) {
  const tables = (
    await c.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename")
  ).rows.map((r) => r.tablename);
  const out = {};
  for (const t of tables) {
    out[t] = Number(
      (await c.query(`SELECT count(*) AS n FROM public."${t.replace(/"/g, '""')}"`)).rows[0].n
    );
  }
  const seq = (
    await c.query(
      "SELECT sequencename AS name, last_value FROM pg_sequences WHERE schemaname = 'public'"
    )
  ).rows;
  const seqs = Object.fromEntries(
    seq.map((r) => [r.name, r.last_value == null ? null : String(r.last_value)])
  );
  const objects = (
    await c.query(`
      SELECT
        (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public')::int AS functions,
        (SELECT count(*) FROM pg_trigger t JOIN pg_class r ON r.oid = t.tgrelid
           JOIN pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = 'public' AND NOT t.tgisinternal)::int AS triggers,
        (SELECT count(*) FROM pg_indexes WHERE schemaname = 'public')::int AS indexes`)
  ).rows[0];
  return { tables: out, seqs, objects };
}

function compareCounts(a, b) {
  const problems = [];
  const names = new Set([...Object.keys(a.tables), ...Object.keys(b.tables)]);
  let rows = 0;
  for (const t of [...names].sort()) {
    if (!(t in b.tables)) problems.push(`таблицы нет в Azure: ${t}`);
    else if (!(t in a.tables)) problems.push(`лишняя таблица в Azure: ${t}`);
    else if (a.tables[t] !== b.tables[t])
      problems.push(`${t}: Neon ${a.tables[t]} ≠ Azure ${b.tables[t]}`);
    rows += a.tables[t] || 0;
  }
  for (const [s, v] of Object.entries(a.seqs)) {
    if (b.seqs[s] !== v) problems.push(`последовательность ${s}: Neon ${v} ≠ Azure ${b.seqs[s]}`);
  }
  for (const k of ['functions', 'triggers', 'indexes']) {
    if (a.objects[k] !== b.objects[k])
      problems.push(`${k}: Neon ${a.objects[k]} ≠ Azure ${b.objects[k]}`);
  }
  return { problems, tables: names.size, rows };
}

// ─── заморозка Neon ─────────────────────────────────────────────────────────

async function setFrozen(on) {
  const c = await client(SOURCE);
  try {
    const db = (await c.query('SELECT current_database() AS db')).rows[0].db;
    const ident = `"${db.replace(/"/g, '""')}"`;
    await c.query(
      on
        ? `ALTER DATABASE ${ident} SET default_transaction_read_only = on`
        : `ALTER DATABASE ${ident} RESET default_transaction_read_only`
    );
    if (on) {
      // Старые сессии (pooler, HTTP-прокси) не знают о новой настройке — обрываем, переподключатся уже «только чтение».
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
  // Проверка новым соединением
  const check = await client(SOURCE);
  try {
    const ro = (await check.query('SHOW default_transaction_read_only')).rows[0]
      .default_transaction_read_only;
    if (on && ro !== 'on')
      fail('Neon не перешёл в «только чтение» — остановлено, ничего не скопировано.');
    if (!on && ro !== 'off') fail('Neon всё ещё «только чтение».');
    if (on) {
      try {
        await check.query('CREATE TEMP TABLE __ro_probe (x int)');
        fail('Запись в Neon всё ещё проходит — остановлено.');
      } catch (e) {
        if (e.code !== '25006') throw e; // read_only_sql_transaction — то, что нужно
      }
    }
    console.log(`  Neon: default_transaction_read_only = ${ro}`);
  } finally {
    await check.end();
  }
}

// ─── режимы ─────────────────────────────────────────────────────────────────

async function showBoth() {
  const s = await client(SOURCE);
  const t = await client(TARGET);
  try {
    const [si, ti] = await Promise.all([info(s), info(t)]);
    console.log(`Neon  (откуда): ${describeDbUrl(SOURCE)}`);
    console.log(
      `   Postgres ${si.version}, ${si.size}, таблиц ${si.tables}, схема ${si.schema}, только чтение: ${si.read_only}`
    );
    console.log(`Azure (куда):   ${describeDbUrl(TARGET)} (пользователь ${ti.user})`);
    console.log(
      `   Postgres ${ti.version}, ${ti.size}, таблиц ${ti.tables}, схема ${ti.schema ?? '—'}`
    );
    return { si, ti };
  } finally {
    await s.end();
    await t.end();
  }
}

async function runCompare() {
  const s = await client(SOURCE);
  const t = await client(TARGET);
  try {
    const [a, b] = await Promise.all([counts(s), counts(t)]);
    const { problems, tables, rows } = compareCounts(a, b);
    if (problems.length) {
      console.log(`\n✖ Расхождения (${problems.length}):`);
      for (const p of problems.slice(0, 40)) console.log(`  ${p}`);
      return false;
    }
    console.log(
      `\n✓ Совпадает: ${tables} таблиц, ${rows} строк, ${Object.keys(a.seqs).length} последовательностей, ` +
        `функций ${a.objects.functions}, триггеров ${a.objects.triggers}, индексов ${a.objects.indexes}`
    );
    return true;
  } finally {
    await s.end();
    await t.end();
  }
}

async function confirm(question, expected) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(question);
  rl.close();
  return answer.trim() === expected;
}

function run(bin, args) {
  const started = Date.now();
  const r = spawnSync(bin, args, { stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.status !== 0) fail(`${path.basename(bin)} завершился с кодом ${r.status}`);
  return ((Date.now() - started) / 1000).toFixed(1);
}

async function runCopy() {
  const pgBin = findPgBin();
  if (!pgBin)
    fail('Нет pg_dump 17. Установите: brew install postgresql@17 (или PG17_BIN=<папка bin>).');

  const { si, ti } = await showBoth();
  if (ti.tables > 0) {
    fail(
      'База Azure flashly не пустая. Пересоздайте её (Azure → Базы данных → удалить и создать flashly) ' +
        'или удалите таблицы, и запустите снова.'
    );
  }
  if (si.read_only === 'on' && !NO_FREEZE) console.log('  (Neon уже заморожен — продолжаем)');

  console.log(`
Будет сделано:
  1. ${NO_FREEZE ? 'БЕЗ заморозки (записи во время копии потеряются!)' : 'Neon прод → «только чтение» (запись в приложении перестанет работать)'}
  2. pg_dump Neon → ${BACKUP_DIR}
  3. pg_restore → Azure flashly (одной транзакцией) + ANALYZE
  4. Сверка числа строк, последовательностей, функций, триггеров, индексов`);
  if (
    !REHEARSE &&
    !(await confirm('\nПереносим РАБОЧУЮ базу? Напишите prod и нажмите Enter: ', 'prod'))
  ) {
    console.log('Отменено, ничего не изменено.');
    return;
  }

  if (!NO_FREEZE && !REHEARSE) {
    console.log('\n1. Заморозка Neon…');
    await setFrozen(true);
  }

  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const file = path.join(BACKUP_DIR, `${REHEARSE ? 'rehearsal' : 'prod'}-${stamp}.dump`);
  console.log(`\n2. Выгрузка → ${file}`);
  const tDump = run(path.join(pgBin, 'pg_dump'), [
    '--format=custom',
    '--no-owner',
    '--no-privileges',
    '--no-publications',
    '--no-subscriptions',
    `--file=${file}`,
    `--dbname=${forLibpq(SOURCE)}`,
  ]);
  console.log(`   ${tDump} с, ${(fs.statSync(file).size / 1024 / 1024).toFixed(1)} МБ`);

  console.log('\n3. Загрузка в Azure…');
  const tRestore = run(path.join(pgBin, 'pg_restore'), [
    '--no-owner',
    '--no-privileges',
    '--single-transaction',
    '--exit-on-error',
    `--dbname=${forLibpq(TARGET)}`,
    file,
  ]);
  console.log(`   ${tRestore} с`);
  const t = await client(TARGET);
  try {
    await t.query('ANALYZE');
  } finally {
    await t.end();
  }

  console.log('\n4. Сверка…');
  const ok = await runCompare();
  if (!ok) {
    fail(
      'Копия не совпала. Vercel НЕ переключайте. Neon ' +
        (NO_FREEZE ? 'не замораживался.' : 'заморожен — снимите: npm run azure:prod -- --unfreeze')
    );
  }

  if (REHEARSE) {
    fs.rmSync(file);
    console.log('\n✓ Репетиция прошла: выгрузка Neon загружается в Azure и совпадает.');
    return;
  }

  console.log(`
Готово. Дальше (plan/new/azure_postgres.md, AzureProd 4):
  a. Vercel → Settings → Environment Variables → POSTGRES_URL (Production) → строка из .env.azure-prod
     и SQL_POOL_MAX = 2 (Production).
  b. Мерж dev → main и push — деплой прода соберётся уже с новой строкой и кодом для Azure.
  c. Проверка прода. Если что-то не так ДО первых записей — вернуть POSTGRES_URL на Neon,
     Redeploy и: npm run azure:prod -- --unfreeze
  Neon остаётся замороженным — это и защита от записи «не туда», и точка отката.`);
}

async function main() {
  console.log(`Режим: ${MODE}\n`);
  if (MODE === '--check') {
    const { si, ti } = await showBoth();
    const bin = findPgBin();
    console.log(`\npg_dump 17: ${bin ? `${bin} ✓` : 'нет — brew install postgresql@17'}`);
    console.log(`Azure пуста: ${ti.tables === 0 ? 'да ✓' : `нет (${ti.tables} таблиц) ✖`}`);
    console.log(
      `Версии совпадают: ${si.version.split(' ')[0] === ti.version.split(' ')[0] ? 'да ✓' : 'нет — проверьте'}`
    );
    console.log('\nНичего не изменено.');
  } else if (MODE === '--compare') {
    process.exitCode = (await runCompare()) ? 0 : 1;
  } else if (MODE === '--unfreeze') {
    if (!(await confirm('Снять «только чтение» с РАБОЧЕЙ базы Neon? Напишите prod: ', 'prod')))
      return;
    await setFrozen(false);
    console.log('Neon снова принимает запись.');
  } else if (REHEARSE) {
    const admin = await client(REHEARSAL_ADMIN);
    try {
      await admin.query(`DROP DATABASE IF EXISTS ${REHEARSAL_DB}`);
      await admin.query(`CREATE DATABASE ${REHEARSAL_DB}`);
      await runCopy();
    } finally {
      await admin.query(`DROP DATABASE IF EXISTS ${REHEARSAL_DB} WITH (FORCE)`);
      await admin.end();
      console.log(`Временная база ${REHEARSAL_DB} удалена.`);
    }
  } else {
    await runCopy();
  }
}

main().catch((e) => fail(e.message || String(e)));
