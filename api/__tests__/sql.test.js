/**
 * Подключение к базе (plan/new/azure_postgres.md, Azure 1): выбор драйвера и текст запроса.
 * Работа с настоящим Postgres — scripts/check-sql-adapter.mjs.
 */
import { describe, expect, it } from '@jest/globals';
import { createSql, databaseUrl, isNeonUrl, templateToQuery } from '../_sql.js';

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
