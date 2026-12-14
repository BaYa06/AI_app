/**
 * Подключение к базе (plan/new/azure_postgres.md, Azure 1): выбор драйвера и текст запроса.
 * Работа с настоящим Postgres — scripts/check-sql-adapter.mjs.
 */
import { describe, expect, it } from '@jest/globals';
import { createSql, databaseUrl, isDeadConnection, isNeonUrl, templateToQuery } from '../_sql.js';

describe('isNeonUrl', () => {
  it('Neon и пустая строка — neon(), как раньше', () => {
    expect(
      isNeonUrl('postgresql://u:p@ep-misty-scene-ahkv29p5.c-3.us-east-1.aws.neon.tech/neondb')
    ).toBe(true);
    expect(isNeonUrl(undefined)).toBe(true);
    expect(isNeonUrl('')).toBe(true);
  });

  it('Azure и любой другой Postgres — pg', () => {
    expect(
      isNeonUrl(
        'postgresql://u:p@flashly-database.postgres.database.azure.com:5432/postgres?sslmode=require'
      )
    ).toBe(false);
    expect(isNeonUrl('postgres://u:p@localhost:5432/db')).toBe(false);
  });
});

describe('databaseUrl', () => {
  it('APP_DATABASE_URL главнее POSTGRES_URL интеграции Neon', () => {
    expect(databaseUrl({ APP_DATABASE_URL: 'postgres://azure/db', POSTGRES_URL: 'neon' })).toBe(
      'postgres://azure/db'
    );
  });

  it('без APP_DATABASE_URL (или пустой) — POSTGRES_URL, как раньше', () => {
    expect(databaseUrl({ POSTGRES_URL: 'neon' })).toBe('neon');
    expect(databaseUrl({ APP_DATABASE_URL: '', POSTGRES_URL: 'neon' })).toBe('neon');
  });
});

describe('isDeadConnection', () => {
  const dropped = new Error('Connection terminated unexpectedly');

  it('запрос не ушёл в базу — повторяем любой', () => {
    const e = new Error('Client has encountered a connection error and is not queryable');
    expect(isDeadConnection(e, 'INSERT INTO t VALUES (1)')).toBe(true);
  });

  it('соединение оборвано — повторяем только чтение', () => {
    expect(isDeadConnection(dropped, 'SELECT * FROM cards')).toBe(true);
    expect(isDeadConnection(dropped, '  with x as (select 1) select * from x')).toBe(true);
    expect(isDeadConnection(dropped, 'INSERT INTO cards VALUES (1)')).toBe(false);
    expect(
      isDeadConnection(dropped, 'WITH x AS (UPDATE t SET a = 1 RETURNING *) SELECT * FROM x')
    ).toBe(false);
  });

  it('база закрыла простаивающее соединение (57P05) — повторяем чтение', () => {
    const e = Object.assign(new Error('terminating connection due to idle-session timeout'), {
      code: '57P05',
    });
    expect(isDeadConnection(e, 'SELECT 1')).toBe(true);
  });

  it('обычные ошибки SQL не повторяем', () => {
    const e = Object.assign(new Error('duplicate key'), { code: '23505' });
    expect(isDeadConnection(e, 'SELECT 1')).toBe(false);
  });
});

describe('templateToQuery', () => {
  const q = (strings, ...values) => templateToQuery(strings, values);

  it('значения → $1…$n по порядку', () => {
    expect(q`SELECT * FROM t WHERE a = ${1} AND b = ${'x'}::uuid`).toEqual({
      text: 'SELECT * FROM t WHERE a = $1 AND b = $2::uuid',
      values: [1, 'x'],
    });
  });

  it('без значений — текст как есть', () => {
    expect(q`SELECT 1`).toEqual({ text: 'SELECT 1', values: [] });
  });
});

describe('pg: вызовы', () => {
  // Пул pg создаётся без соединения — к базе не ходим, проверяем только формы вызова
  const sql = createSql('postgres://u:p@localhost:1/none');

  it('запрос ленивый: без await к базе не идёт', () => {
    const query = sql`SELECT ${1}`;
    expect(query.text).toBe('SELECT $1');
    expect(query.promise).toBeNull();
  });

  it('вложенный sql`…` встраивается, значения нумеруются дальше', () => {
    const inner = (id) => sql`SELECT id FROM card_sets WHERE course_id = ${id}::uuid`;
    const query = sql`SELECT * FROM cards WHERE a = ${1} AND set_id IN (${inner('c')}) AND b = ${2}`;
    expect(query.build()).toEqual({
      text: 'SELECT * FROM cards WHERE a = $1 AND set_id IN (SELECT id FROM card_sets WHERE course_id = $2::uuid) AND b = $3',
      values: [1, 'c', 2],
    });
  });

  it('sql.query внутрь шаблона не вставляется', () => {
    expect(() => sql`SELECT ${sql.query('SELECT 1')}`.build()).toThrow(/только sql/);
  });

  it('не шаблон — понятная ошибка', () => {
    expect(() => sql('SELECT 1')).toThrow(/шаблон/);
  });

  it('транзакция без запросов sql — понятная ошибка', async () => {
    await expect(sql.transaction(['SELECT 1'])).rejects.toThrow(/массив запросов/);
  });
});
