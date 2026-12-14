#!/usr/bin/env node
// Нагрузка на НАСТОЯЩИЕ функции Vercel staging + слежение за соединениями Azure
// (plan/new/azure_postgres.md, AzureProd 6). Проверяет то, что сломало прод 13.12.2026:
// под нагрузкой Vercel поднимает много экземпляров функций; после нагрузки их соединения
// должны закрыться сами (attachDatabasePool + простой 5 с), а не висеть до заполнения слотов.
//
//   node scripts/load-http-staging.mjs [--concurrency=60] [--duration=60] [--after=60] [--pause=0]
//   --pause=3000 — как у прода: редкие запросы, между ними экземпляры засыпают (мс, случайно 0…pause)
//
// Бьёт только по публичным адресам, которые читают базу без входа (каталог библиотеки,
// страница общего набора). Соединения считает в базе flashly_staging (строка AZURE_URL из
// .env.staging, только чтение pg_stat_activity). Прод не трогает.

import fs from 'node:fs';
import { parse } from 'dotenv';
import pg from 'pg';
import { classifyDatabase } from './lib/db-target.mjs';

const arg = (name, def) => {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? Number(a.split('=')[1]) : def;
};
const BASE = 'https://ai-app-git-dev-baya06s-projects.vercel.app';
const CONCURRENCY = arg('concurrency', 60);
const DURATION_S = arg('duration', 60);
const AFTER_S = arg('after', 60);
const PAUSE_MS = arg('pause', 0);
const PATHS = ['/api/library?action=list', '/api/share?action=page&code=zzzzzz'];

const url = parse(fs.readFileSync('.env.staging')).AZURE_URL;
if (classifyDatabase(url) !== 'staging') throw new Error('AZURE_URL в .env.staging — не staging');
// Связь Mac → Дания иногда рвётся (ECONNRESET) — подключаемся с повтором, с таймаутами,
// чтобы тест не висел
let monitor;
for (let attempt = 1; ; attempt++) {
  monitor = new pg.Client({
    connectionString: url.replace('sslmode=require', 'sslmode=verify-full'),
    connectionTimeoutMillis: 10000,
    query_timeout: 10000,
  });
  monitor.on('error', (e) => console.log(`  (слежение: ${e.message})`));
  try {
    await monitor.connect();
    break;
  } catch (e) {
    if (attempt >= 5) throw e;
    console.log(`  подключение к Azure: ${e.code || e.message}, повтор ${attempt}…`);
    await new Promise((r) => setTimeout(r, 3000));
  }
}

const t0 = Date.now();
const sec = () => ((Date.now() - t0) / 1000).toFixed(0).padStart(3);
const timeline = [];
let maxConn;

async function sample(phase) {
  const r = (
    await monitor.query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE state = 'active')::int AS active,
              count(*) FILTER (WHERE state = 'idle')::int AS idle,
              count(DISTINCT client_addr)::int AS hosts
         FROM pg_stat_activity
        WHERE datname = 'flashly_staging' AND backend_type = 'client backend'
          AND pid <> pg_backend_pid()`
    )
  ).rows[0];
  const all = (
    await monitor.query(
      "SELECT count(*)::int AS n FROM pg_stat_activity WHERE backend_type = 'client backend'"
    )
  ).rows[0].n;
  maxConn ??= Number((await monitor.query('SHOW max_connections')).rows[0].max_connections);
  timeline.push({ t: Number(sec()), phase, ...r, all });
  console.log(
    `${sec()} с  ${phase.padEnd(8)} staging: ${String(r.total).padStart(2)} (active ${r.active}, idle ${r.idle}, адресов ${r.hosts})  весь сервер: ${all}/${maxConn}`
  );
}

const stats = { ok: 0, fail: 0, codes: {}, ms: [] };
let running = true;

async function worker(i) {
  let n = i;
  while (running) {
    const path = PATHS[n++ % PATHS.length];
    const started = Date.now();
    try {
      const res = await fetch(BASE + path, { signal: AbortSignal.timeout(20000) });
      await res.arrayBuffer();
      stats.codes[res.status] = (stats.codes[res.status] || 0) + 1;
      if (res.status >= 500) stats.fail++;
      else stats.ok++;
    } catch {
      stats.fail++;
      stats.codes.network = (stats.codes.network || 0) + 1;
    }
    stats.ms.push(Date.now() - started);
    if (PAUSE_MS) await new Promise((r) => setTimeout(r, Math.random() * PAUSE_MS));
  }
}

console.log(
  `Нагрузка: ${CONCURRENCY} одновременных запросов${PAUSE_MS ? `, пауза до ${PAUSE_MS} мс` : ''}, ${DURATION_S} с, потом ${AFTER_S} с наблюдения\n${BASE}\n`
);
await sample('до');
const sampler = setInterval(() => sample(running ? 'нагрузка' : 'после').catch(() => {}), 2000);
const workers = Array.from({ length: CONCURRENCY }, (_, i) => worker(i));
await new Promise((r) => setTimeout(r, DURATION_S * 1000));
running = false;
await Promise.all(workers);
const endLoad = Number(sec());
await new Promise((r) => setTimeout(r, AFTER_S * 1000));
clearInterval(sampler);
await sample('итог');
await monitor.end();

const ms = stats.ms.sort((a, b) => a - b);
const p = (q) => ms[Math.min(ms.length - 1, Math.floor(q * ms.length))];
const load = timeline.filter((x) => x.phase === 'нагрузка');
const after = timeline.filter((x) => x.t > endLoad);
const drained = after.find((x) => x.total <= 1);
console.log(`
Запросов: ${ms.length} (${(ms.length / DURATION_S).toFixed(1)}/с), ошибок: ${stats.fail}, коды: ${JSON.stringify(stats.codes)}
Время ответа: p50 ${p(0.5)} мс, p95 ${p(0.95)} мс, max ${ms[ms.length - 1]} мс
Соединений staging: пик ${Math.max(0, ...load.map((x) => x.total))}, весь сервер пик ${Math.max(0, ...timeline.map((x) => x.all))}/${maxConn}
После нагрузки: ${drained ? `освободились за ${drained.t - endLoad} с ✓` : `НЕ освободились за ${AFTER_S} с ✖ (осталось ${after.at(-1)?.total})`}`);
