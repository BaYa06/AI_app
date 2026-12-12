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
import { log } from './_log.js';

/** Соединений на экземпляр функции: у Azure Burstable лимит ~50 и нет PgBouncer. */
const POOL_MAX = 3;
/** Соединение без дела закрываем — экземпляры Vercel живут долго, а соединения у базы общие. */
const IDLE_MS = 10_000;
const CONNECT_TIMEOUT_MS = 10_000;

export function isNeonUrl(url) {
  if (!url) return true;
  try {
    return new URL(url).hostname.endsWith('.neon.tech');
  } catch {
    return true;
  }
}

export function createSql(url = process.env.POSTGRES_URL) {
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
    pools.set(url, pool);
  }
  return pool;
}

/** Шаблон sql`…${v}…` → текст с $1…$n и значения. */
export function templateToQuery(strings, values) {
  let text = strings[0];
  for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
  return { text, values };
}

/**
 * Ленивый запрос, как у neon(): выполняется при await (then). Пока не выполнен — его можно
 * передать в sql.transaction([...]), и он выполнится там, на соединении транзакции.
 */
class PgQuery {
  constructor(pool, text, values) {
    this.pool = pool;
    this.text = text;
    this.values = values;
    this.promise = null;
  }

  run(client) {
    return client.query(this.text, this.values).then((r) => r.rows);
  }

  then(onFulfilled, onRejected) {
    if (!this.promise) this.promise = this.run(this.pool);
    return this.promise.then(onFulfilled, onRejected);
  }

  catch(onRejected) {
    return this.then(undefined, onRejected);
  }

  finally(onFinally) {
    return this.then().finally(onFinally);
  }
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
    const q = templateToQuery(strings, values);
    return new PgQuery(pool, q.text, q.values);
  };

  sql.query = (text, params = []) => new PgQuery(pool, text, params);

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
