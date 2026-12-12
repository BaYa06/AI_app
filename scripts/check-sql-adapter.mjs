/**
 * Проверка api/_sql.js на настоящем Postgres (plan/new/azure_postgres.md, Azure 1).
 * Только временная таблица в своей сессии — данные базы не трогает.
 *
 *   node scripts/check-sql-adapter.mjs 'postgres://user:pass@host:5432/db'
 *
 * Строка Neon — проверяет neon(), любая другая — pg. Типы ответа должны совпасть у обоих.
 */
import { createSql, isNeonUrl } from '../api/_sql.js';

const url = process.argv[2];
if (!url) {
  console.error('Укажите строку подключения первым аргументом');
  process.exit(1);
}
const sql = createSql(url);
let failed = 0;
function check(name, ok, got) {
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : ` — получено: ${JSON.stringify(got)}`}`);
  if (!ok) failed++;
}

console.log(`Драйвер: ${isNeonUrl(url) ? 'neon()' : 'pg'}`);

const [row] = await sql`
  SELECT ${'a'}::text AS t, 7::bigint AS big, COUNT(*) AS cnt, 1.5::numeric AS num, 3::int AS i,
         '2026-12-12'::date AS d, NOW() AS ts, '{"k":1}'::jsonb AS j, ARRAY[1,2] AS arr,
         ${null}::text AS nul, true AS b
`;
check('текст', row.t === 'a', row.t);
check('bigint → строка', row.big === '7', row.big);
check('COUNT(*) → строка', row.cnt === '1', row.cnt);
check('numeric → строка', row.num === '1.5', row.num);
check('int → число', row.i === 3, row.i);
check('date → Date', row.d instanceof Date, row.d);
check('timestamptz → Date', row.ts instanceof Date, row.ts);
check('jsonb → объект', row.j?.k === 1, row.j);
check('массив', Array.isArray(row.arr) && row.arr[1] === 2, row.arr);
check('null', row.nul === null, row.nul);
check('boolean', row.b === true, row.b);

const viaQuery = await sql.query('SELECT $1::int + $2::int AS s', [2, 3]);
check('sql.query', viaQuery[0]?.s === 5, viaQuery);

const [obj] = await sql`SELECT ${JSON.stringify({ a: 1 })}::jsonb AS j, ${[1, 2]}::int[] AS a`;
check('параметры json и массив', obj.j.a === 1 && obj.a[0] === 1, obj);

// Вложенный запрос, как courseSetIdsSql в api/_course.js
const inner = (n) => sql`SELECT g FROM generate_series(1, ${n}::int) AS g`;
const nested = await sql`SELECT COUNT(*)::int AS c FROM generate_series(1, 10) AS x
                         WHERE x IN (${inner(3)}) AND x > ${1}::int`;
check('вложенный sql`…`', nested[0]?.c === 2, nested);

if (!isNeonUrl(url)) {
  // Транзакция: временная таблица живёт в соединении — проверяем на соединении транзакции
  const res = await sql.transaction([
    sql`CREATE TEMP TABLE adapter_check (n int) ON COMMIT DROP`,
    sql`INSERT INTO adapter_check VALUES (1), (2)`,
    sql`SELECT COUNT(*)::int AS c FROM adapter_check`,
  ]);
  check('транзакция: ответы по порядку', res.length === 3 && res[2][0].c === 2, res);

  let rolledBack = false;
  try {
    await sql.transaction((s) => [s`SELECT 1`, s`SELECT * FROM no_such_table_adapter_check`]);
  } catch (e) {
    rolledBack = e.code === '42P01';
  }
  check('транзакция: ошибка с кодом Postgres', rolledBack, rolledBack);

  const after = await sql`SELECT 1 AS one`;
  check('соединение вернулось в пул после ошибки', after[0].one === 1, after);

  const [lvl] = await sql.transaction([sql`SHOW transaction_isolation`], {
    isolationLevel: 'Serializable',
  });
  check('isolationLevel', lvl[0].transaction_isolation === 'serializable', lvl);
}

console.log(failed ? `\nОшибок: ${failed}` : '\nВсё сходится');
process.exit(failed ? 1 : 0);
