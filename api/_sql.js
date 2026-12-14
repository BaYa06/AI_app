/**
 * Подключение к базе (plan/new/azure_postgres.md, Azure 1).
 *
 * createSql(url) отдаёт функцию sql с тем же поведением, что neon() из @neondatabase/serverless:
 *   await sql`SELECT … ${value}`         — массив строк;
 *   await sql.query('SELECT … $1', [v])  — массив строк;
 *   await sql.transaction([sql`…`, …])   — массив ответов, всё в одной транзакции.
 *
 * Строка Neon (*.neon.tech) или пустая — neon() как раньше (прод). Любая другая (Azure и т.п.) —
 * драйвер pg: Neon принимает запросы по HTTP, обычный Postgres — только по TCP.
 * Типы ответа у обоих одинаковые (pg-types): bigint и numeric — строки, date/timestamptz — Date.
 */
import { neon } from '@neondatabase/serverless';
import pg from 'pg';
import { attachDatabasePool } from '@vercel/functions';
import { log } from './_log.js';

/**
 * Соединений на экземпляр функции: у Azure Burstable лимит ~50 (рабочих 35) и нет PgBouncer.
 * По умолчанию 1: под нагрузкой Vercel поднимает много экземпляров, и запас в каждом съедал
 * все слоты (замер 13.12.2026: 2 функции × ~11 экземпляров × 3 = 34, все без дела).
 * SQL_POOL_MAX — только для нагрузочного скрипта (scripts/load-live-test.ts): один процесс
 * изображает несколько экземпляров Vercel.
 */
const POOL_MAX = Number(process.env.SQL_POOL_MAX) > 0 ? Number(process.env.SQL_POOL_MAX) : 1;
/**
 * Соединение без дела закрываем быстро: у базы ~35 рабочих слотов на прод и staging вместе,
 * а функций 12, у каждой свои экземпляры. attachDatabasePool держит экземпляр живым, пока
 * пул не закроет простаивающие соединения, — иначе Vercel усыпляет экземпляр с открытыми
 * соединениями и они висят (сбой 13.12.2026: все слоты заняты, прод лёг).
 */
const IDLE_MS = 5_000;
const CONNECT_TIMEOUT_MS = 10_000;

export function isNeonUrl(url) {
  if (!url) return true;
  try {
    return new URL(url).hostname.endsWith('.neon.tech');
  } catch {
    return true;
  }
}

/**
 * Строка базы: APP_DATABASE_URL, если задана, иначе POSTGRES_URL.
 * POSTGRES_URL для Production создаёт интеграция Neon в Vercel — вручную её не поменять.
 * Прод на Azure (plan/new/azure_postgres.md, AzureProd 4) включается своей переменной
 * APP_DATABASE_URL, откат — удалить её (снова Neon из интеграции).
 */
export function databaseUrl(env = process.env) {
  return env.APP_DATABASE_URL || env.POSTGRES_URL;
}

export function createSql(url = databaseUrl()) {
  return isNeonUrl(url) ? neon(url) : pgSql(url);
}

// ─── pg ─────────────────────────────────────────────────────────────────────

const pools = new Map();

function getPool(url) {
  let pool = pools.get(url);
  if (!pool) {
    pool = new pg.Pool({
      connectionString: url,
      max: POOL_MAX,
      idleTimeoutMillis: IDLE_MS,
      connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    });
    // Обрыв простаивающего соединения (база перезапустилась) не должен ронять функцию
    pool.on('error', (e) => log.warn('sql', `idle connection error: ${e.message}`));
    attachDatabasePool(pool);
    pools.set(url, pool);
  }
  return pool;
}

/**
 * Шаблон sql`…${v}…` → текст с $1…$n и значения. Вложенный sql`…` (как в neon 1.x:
 * `IN (${courseSetIdsSql(sql, id)})`) встраивается в текст, его значения нумеруются дальше.
 */
export function templateToQuery(strings, values) {
  const out = { text: '', values: [] };
  appendTemplate(out, strings, values);
  return out;
}

function appendTemplate(out, strings, values) {
  out.text += strings[0];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v instanceof PgQuery) {
      if (!v.strings) throw new Error('sql: внутрь шаблона можно вставить только sql`…`');
      appendTemplate(out, v.strings, v.values);
    } else {
      out.values.push(v);
      out.text += `$${out.values.length}`;
    }
    out.text += strings[i + 1];
  }
}

/**
 * Ленивый запрос, как у neon(): выполняется при await (then). Пока не выполнен — его можно
 * передать в sql.transaction([...]), и он выполнится там, на соединении транзакции.
 */
class PgQuery {
  /** Шаблон: strings + values; sql.query: text + values (вкладывать нельзя). */
  constructor(pool, { strings = null, text = null, values }) {
    this.pool = pool;
    this.strings = strings;
    this.rawText = text;
    this.values = values;
    this.promise = null;
  }

  build() {
    return this.strings
      ? templateToQuery(this.strings, this.values)
      : { text: this.rawText, values: this.values };
  }

  get text() {
    return this.build().text;
  }

  run(client) {
    const q = this.build();
    return client.query(q.text, q.values).then((r) => r.rows);
  }

  then(onFulfilled, onRejected) {
    if (!this.promise) {
      this.promise = this.run(this.pool).catch((e) => {
        if (!isDeadConnection(e, this.build().text)) throw e;
        log.warn('sql', `retry on dead connection: ${e.message}`);
        return this.run(this.pool);
      });
    }
    return this.promise.then(onFulfilled, onRejected);
  }

  catch(onRejected) {
    return this.then(undefined, onRejected);
  }

  finally(onFinally) {
    return this.then().finally(onFinally);
  }
}

/**
 * Запрос попал на соединение, которое база уже закрыла (idle_session_timeout у базы,
 * перезапуск): повторить один раз можно, если запрос до базы точно не дошёл или ничего не
 * меняет. Транзакции не повторяем.
 */
const NOT_SENT = /not queryable|Client was closed/i;
const DROPPED = /Connection terminated|ECONNRESET|terminating connection/i;
const READ_ONLY = /^\s*(select|with)\b/i;
const WRITES = /\b(insert|update|delete|merge|alter|create|drop|truncate)\b/i;

export function isDeadConnection(error, text = '') {
  const message = error?.message || '';
  if (NOT_SENT.test(message)) return true;
  // 57P01/57P05 — база закрыла соединение (выключение, idle_session_timeout)
  const dropped = DROPPED.test(message) || error?.code === '57P01' || error?.code === '57P05';
  return dropped && READ_ONLY.test(text) && !WRITES.test(text);
}

const ISOLATION = {
  ReadUncommitted: 'READ UNCOMMITTED',
  ReadCommitted: 'READ COMMITTED',
  RepeatableRead: 'REPEATABLE READ',
  Serializable: 'SERIALIZABLE',
};

function pgSql(url) {
  const pool = getPool(url);

  const sql = (strings, ...values) => {
    if (!Array.isArray(strings) || !Array.isArray(strings.raw)) {
      throw new Error('sql: вызывайте как шаблон sql`…` или sql.query(text, params)');
    }
    return new PgQuery(pool, { strings, values });
  };

  sql.query = (text, params = []) => new PgQuery(pool, { text, values: params });

  /** Как neon(): массив запросов (или функция sql → массив), ответ — массив результатов. */
  sql.transaction = async (queries, opts = {}) => {
    const list = typeof queries === 'function' ? queries(sql) : queries;
    if (!Array.isArray(list) || list.some((q) => !(q instanceof PgQuery))) {
      throw new Error('sql.transaction: нужен массив запросов sql`…` / sql.query(…)');
    }
    const modes = [];
    if (opts.isolationLevel && ISOLATION[opts.isolationLevel]) {
      modes.push(`ISOLATION LEVEL ${ISOLATION[opts.isolationLevel]}`);
    }
    if (opts.readOnly) modes.push('READ ONLY');
    if (opts.deferrable) modes.push('DEFERRABLE');

    const client = await pool.connect();
    try {
      await client.query(modes.length ? `BEGIN ${modes.join(' ')}` : 'BEGIN');
      const results = [];
      for (const q of list) results.push(await q.run(client));
      await client.query('COMMIT');
      return results;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  };

  return sql;
}
