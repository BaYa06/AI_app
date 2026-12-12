/**
 * Нагрузка живого теста на staging: класс опрашивает сервер и отвечает (plan/new/azure_postgres.md).
 *
 *   npx tsx scripts/load-live-test.ts --staging
 *   npx tsx scripts/load-live-test.ts --staging --students=100 --duration=120 --instances=5
 *
 * Только staging. Создаёт учителя, курс, набор из 20 слов и N учеников с пометкой LOAD-CHECK,
 * вызывает НАСТОЯЩИЙ api/test.js (те же запросы, что на сервере) и в конце всё удаляет.
 * Вход Supabase подменяет локальный сервер, realtime выключен (TEST_BROADCAST_OFF).
 *
 * Как в приложении:
 *   лобби — ученики опрашивают monitor каждые 2 с (TestWaitingScreen), учитель — каждые 3 с;
 *   тест — ученики отвечают раз в 4–8 с и опрашивают monitor каждые 3 с (с запасом: в
 *   приложении во время вопросов опроса нет), учитель — каждые 4 с (LiveTestScreen).
 *
 * --instances — сколько экземпляров Vercel изображаем: соединений с базой = instances × 3.
 * Пока идёт тест, смотрите в Azure: сервер → Monitoring → Metrics → CPU percent,
 * CPU Credits Remaining, Active connections.
 */
import http from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { connect, describeDatabaseTarget, getDatabaseUrl, isStagingRun } from './lib/db';

const TAG = 'LOAD-CHECK';
const RUN = randomBytes(2).toString('hex').toUpperCase();

function arg(name: string, def: number): number {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  const n = a ? Number(a.split('=')[1]) : def;
  return Number.isFinite(n) && n > 0 ? n : def;
}
const STUDENTS = arg('students', 100);
const DURATION_SEC = arg('duration', 120);
const LOBBY_SEC = arg('lobby', 20);
const INSTANCES = arg('instances', 5);
const QUESTIONS = 20;

type Res = { status: number; body: any; ms: number };
type Handler = (req: any, res: any) => Promise<unknown>;

async function startFakeSupabase(): Promise<{ url: string; close: () => void }> {
  const server = http.createServer((req, res) => {
    const auth = String(req.headers.authorization || '');
    const id = (auth.startsWith('Bearer ') ? auth.slice(7) : '').split('.').pop() || '';
    if (req.url?.startsWith('/auth/v1/user') && /^[0-9a-f-]{36}$/.test(id)) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id, aud: 'authenticated', role: 'authenticated', email: null }));
      return;
    }
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ message: 'invalid token' }));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, close: () => server.close() };
}

function tokenFor(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })
  ).toString('base64url');
  return `h.${payload}.${userId}`;
}

// ─── Замеры ───────────────────────────────────────────────────────────────────

const timings = new Map<string, number[]>();
const statuses = new Map<string, number>();
const errorSamples: string[] = [];

let test: Handler;
async function call(
  user: string,
  method: 'GET' | 'POST',
  action: string,
  data: Record<string, unknown> = {},
  measure = true
): Promise<Res> {
  const req = {
    method,
    query: method === 'GET' ? { action, ...data } : { action },
    body: method === 'POST' ? data : {},
    headers: { authorization: `Bearer ${tokenFor(user)}`, 'user-agent': 'load-live-test' },
  };
  const started = performance.now();
  const r = await new Promise<{ status: number; body: any }>((resolve) => {
    let status = 200;
    const res: any = {
      setHeader: () => res,
      status(code: number) {
        status = code;
        return res;
      },
      json(b: unknown) {
        resolve({ status, body: b });
        return res;
      },
      end() {
        resolve({ status, body: null });
        return res;
      },
    };
    test(req, res).catch((e) => resolve({ status: 599, body: String(e?.message || e) }));
  });
  const ms = performance.now() - started;
  if (measure) {
    if (!timings.has(action)) timings.set(action, []);
    timings.get(action)!.push(ms);
    const key = `${action} ${r.status}`;
    statuses.set(key, (statuses.get(key) || 0) + 1);
    if (r.status >= 500 && errorSamples.length < 5) {
      errorSamples.push(`${action}: ${JSON.stringify(r.body).slice(0, 200)}`);
    }
  }
  return { ...r, ms };
}

function pct(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const jitter = (min: number, max: number) => min + Math.random() * (max - min);

/** Повторять fn раз в periodMs (первый раз — со случайным сдвигом, как разные телефоны) до stopAt. */
async function every(periodMs: number, stopAt: () => boolean, fn: () => Promise<unknown>) {
  await sleep(Math.random() * periodMs);
  while (!stopAt()) {
    const t = Date.now();
    await fn();
    await sleep(Math.max(0, periodMs - (Date.now() - t)));
  }
}

const WORDS = [
  'airport',
  'passport',
  'luggage',
  'customs',
  'border',
  'ticket',
  'flight',
  'delay',
  'gate',
  'departure',
  'arrival',
  'pilot',
  'window',
  'aisle',
  'suitcase',
  'crew',
  'runway',
  'terminal',
  'visa',
  'tourist',
];

async function main() {
  const target = describeDatabaseTarget();
  if (!isStagingRun || !target.isStaging || target.isProd) {
    console.error(`Только staging: запустите с --staging (сейчас ${target.host}).`);
    process.exit(2);
  }
  const fake = await startFakeSupabase();
  process.env.POSTGRES_URL = getDatabaseUrl();
  process.env.SUPABASE_URL = fake.url;
  process.env.SUPABASE_ANON_KEY = 'load-check';
  process.env.TEST_BROADCAST_OFF = '1';
  process.env.SQL_POOL_MAX = String(INSTANCES * 3);
  test = (await import('../api/test.js')).default as Handler;

  console.log(
    `\nНагрузка живого теста — база ${target.host}\n` +
      `учеников ${STUDENTS}, лобби ${LOBBY_SEC} с, тест ${DURATION_SEC} с, ` +
      `экземпляров ${INSTANCES} (соединений до ${INSTANCES * 3})\n`
  );

  const db = await connect();
  // Сеть до базы: скрипт идёт с этого компьютера, а сервер Vercel (arn1) стоит рядом с базой.
  // Время ответа ниже включает эту задержку на каждый запрос к базе (у monitor их 6–8).
  const rtts: number[] = [];
  for (let i = 0; i < 10; i++) {
    const t = performance.now();
    await db.query('SELECT 1');
    rtts.push(performance.now() - t);
  }
  const rtt = [...rtts].sort((a, b) => a - b)[5];
  console.log(`Задержка сети до базы с этого компьютера: ~${rtt.toFixed(0)} мс на запрос`);
  const teacher = randomUUID();
  const students = Array.from({ length: STUDENTS }, () => randomUUID());
  const users = [teacher, ...students];
  let courseId = '';
  let sessionId = '';
  let sampler: ReturnType<typeof setInterval> | null = null;
  try {
    console.log('Подготовка: пользователи, курс, набор…');
    await db.query(
      `INSERT INTO users (id, display_name, user_name)
       SELECT u, $2 || ' ' || i, $2 || ' ' || i FROM unnest($1::uuid[]) WITH ORDINALITY AS t(u, i)`,
      [users, `${TAG} ${RUN}`]
    );
    courseId = (
      await db.query<{ id: string }>(
        `INSERT INTO courses (user_id, title) VALUES ($1, $2) RETURNING id`,
        [teacher, `${TAG} курс`]
      )
    ).rows[0].id;
    await db.query(
      `INSERT INTO course_members (course_id, user_id, role)
       SELECT $1, u, 'student' FROM unnest($2::uuid[]) AS u`,
      [courseId, students]
    );
    const setId = (
      await db.query<{ id: string }>(
        `INSERT INTO card_sets (user_id, title, course_id, language_from, language_to)
         VALUES ($1, $2, $3, 'en', 'ru') RETURNING id`,
        [teacher, `${TAG} набор`, courseId]
      )
    ).rows[0].id;
    await db.query(
      `INSERT INTO cards (set_id, front, back, sort_order)
       SELECT $1, w, w || ' (перевод)', i FROM unnest($2::text[]) WITH ORDINALITY AS t(w, i)`,
      [setId, WORDS]
    );

    const created = await call(teacher, 'POST', 'create', {
      setId,
      courseId,
      questionCount: QUESTIONS,
      timePerQuestion: 0,
    });
    if (created.status !== 201)
      throw new Error(`create → ${created.status} ${JSON.stringify(created.body)}`);
    sessionId = created.body.sessionId;

    console.log(`Вход ${STUDENTS} учеников по коду…`);
    const participants = new Map<string, string>();
    await Promise.all(
      students.map(async (s) => {
        await sleep(Math.random() * 3000);
        const j = await call(s, 'POST', 'join', { code: created.body.code });
        if (j.status === 200) participants.set(s, j.body.participantId);
      })
    );
    console.log(`  вошли: ${participants.size} из ${STUDENTS}`);
    const orders = new Map<string, string[]>();
    const rows = await db.query<{ user_id: string; question_order: string[] }>(
      `SELECT user_id, question_order FROM test_participants WHERE session_id = $1`,
      [sessionId]
    );
    for (const r of rows.rows) orders.set(r.user_id, r.question_order);

    // Соединения с базой: раз в 2 с, отдельным соединением скрипта
    let maxConn = 0;
    let maxActive = 0;
    sampler = setInterval(async () => {
      try {
        const r = await db.query<{ total: number; active: number }>(
          `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE state = 'active')::int AS active
           FROM pg_stat_activity WHERE backend_type = 'client backend'`
        );
        maxConn = Math.max(maxConn, r.rows[0].total);
        maxActive = Math.max(maxActive, r.rows[0].active);
      } catch {}
    }, 2000);

    console.log(`Лобби ${LOBBY_SEC} с: ученики опрашивают каждые 2 с…`);
    const lobbyEnd = Date.now() + LOBBY_SEC * 1000;
    const lobbyOver = () => Date.now() > lobbyEnd;
    await Promise.all([
      every(3000, lobbyOver, () => call(teacher, 'GET', 'monitor', { sessionId })),
      ...[...participants.keys()].map((s) =>
        every(2000, lobbyOver, () => call(s, 'GET', 'monitor', { sessionId }))
      ),
    ]);

    const started = await call(teacher, 'POST', 'start', { sessionId });
    if (started.status !== 200) throw new Error(`start → ${started.status}`);

    console.log(`Тест ${DURATION_SEC} с: ответы раз в 4–8 с + опрос каждые 3 с…`);
    const testEnd = Date.now() + DURATION_SEC * 1000;
    const testOver = () => Date.now() > testEnd;
    const progress = setInterval(() => {
      const left = Math.max(0, Math.round((testEnd - Date.now()) / 1000));
      const n = timings.get('monitor')?.length || 0;
      process.stdout.write(`  осталось ${left} с, запросов monitor: ${n}\r`);
    }, 5000);
    await Promise.all([
      every(4000, testOver, () => call(teacher, 'GET', 'monitor', { sessionId })),
      ...[...participants.entries()].flatMap(([s, participantId]) => {
        const order = orders.get(s) || [];
        let next = 0;
        return [
          every(3000, testOver, () => call(s, 'GET', 'monitor', { sessionId })),
          (async () => {
            while (!testOver() && next < order.length) {
              await sleep(jitter(4000, 8000));
              if (testOver()) break;
              const cardId = order[next++];
              await call(s, 'POST', 'answer', {
                participantId,
                cardId,
                chosenAnswer: Math.random() < 0.7 ? 'верно?' : '',
                timeSpentSec: 5,
              });
            }
          })(),
        ];
      }),
    ]);
    clearInterval(progress);
    await call(teacher, 'POST', 'finish', { sessionId }, false);

    // ─── Итоги ───
    const totalSec = LOBBY_SEC + DURATION_SEC;
    console.log('\n\nВремя ответа сервера (вызов обработчика: база + логика), мс');
    console.log('действие      запросов   p50    p95    p99    max');
    for (const [action, list] of timings) {
      const s = [...list].sort((a, b) => a - b);
      console.log(
        `${action.padEnd(13)} ${String(s.length).padStart(7)} ${pct(s, 50).toFixed(0).padStart(6)} ` +
          `${pct(s, 95).toFixed(0).padStart(6)} ${pct(s, 99).toFixed(0).padStart(6)} ` +
          `${s[s.length - 1].toFixed(0).padStart(6)}`
      );
    }
    const all = [...timings.values()].reduce((n, l) => n + l.length, 0);
    console.log(`\nВсего запросов: ${all}, в среднем ${(all / totalSec).toFixed(1)} в секунду`);
    console.log('Ответы по статусам:');
    for (const [k, v] of [...statuses].sort()) console.log(`  ${k}: ${v}`);
    if (errorSamples.length) console.log('Примеры ошибок:\n  ' + errorSamples.join('\n  '));
    console.log(
      `\nСоединения с базой (все клиенты сервера): максимум ${maxConn}, из них одновременно ` +
        `выполнялись ${maxActive}. Лимит B1ms — 50, из них 10 служебные.`
    );
    // Как в приложении: лобби — опрос раз в 2 с; тест — опрос раз в 3 с и ответ раз в ~6 с
    const expected =
      (LOBBY_SEC * (STUDENTS / 2 + 1 / 3) + DURATION_SEC * (STUDENTS / 3 + STUDENTS / 6 + 1 / 4)) /
      totalSec;
    console.log(
      `Ожидалось ~${expected.toFixed(1)} запросов в секунду. Если вышло заметно меньше — скрипт ` +
        'упёрся в сеть или пул: увеличьте --instances (не больше 12: 36 соединений из ~40).'
    );
    console.log(
      `\nВремя ответа включает сеть до базы (~${rtt.toFixed(0)} мс × 6–8 запросов у monitor). ` +
        'На Vercel arn1 база рядом, там это единицы мс — оценка: p50 минус ~7 × задержка.'
    );
    console.log(
      'CPU и CPU Credits Remaining смотрите в Azure → Monitoring → Metrics за это время.'
    );
  } finally {
    if (sampler) clearInterval(sampler);
    const cleanup: [string, unknown[]][] = [
      [`DELETE FROM test_sessions WHERE course_id = $1`, [courseId]],
      [`DELETE FROM card_progress WHERE user_id = ANY($1)`, [users]],
      [`DELETE FROM card_sets WHERE course_id = $1`, [courseId]],
      [`DELETE FROM courses WHERE id = $1`, [courseId]],
      [`DELETE FROM api_rate_limits WHERE user_id = ANY($1)`, [users]],
      [`DELETE FROM users WHERE id = ANY($1)`, [users]],
    ];
    for (const [text, params] of cleanup) {
      if (!courseId && text.includes('course_id')) continue;
      try {
        await db.query(text, params);
      } catch (e) {
        console.error(`  ! очистка: ${text} — ${(e as Error).message}`);
      }
    }
    await db.end();
    fake.close();
    console.log(`Временные данные ${TAG} ${RUN} удалены.`);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
