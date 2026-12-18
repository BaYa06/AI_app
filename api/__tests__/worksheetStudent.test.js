/**
 * Тест с пропусками глазами ученика (plan/new/test_builder.md, этап 4).
 * Правила попытки — чистые функции; SQL подставной (как в homeworkStudent.test.js).
 */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { listGaps, parseMarkup } from '../_worksheet/model.js';
import { attemptDeadline, cannotStart, cleanAnswers } from '../_worksheet/attempt.js';

const ME = '11111111-1111-4111-8111-111111111111';
const HW = '66666666-6666-4666-8666-666666666666';

let mockQueries = [];
let mockRules = [];
function mockSql(strings, ...values) {
  const text = strings.join('?').replace(/\s+/g, ' ').trim();
  mockQueries.push({ text, values });
  const rule = mockRules.find(([re]) => re.test(text));
  return Promise.resolve(rule ? rule[1](values) : []);
}
let mockUser = null;

jest.mock('@neondatabase/serverless', () => ({ neon: () => mockSql }));
jest.mock('../_db-init.js', () => ({ ensureDatabaseInitialized: async () => {} }));
jest.mock('../_log.js', () => ({
  log: { error: () => {}, warn: () => {}, info: () => {}, debug: () => {} },
}));
jest.mock('../_auth.js', () => ({
  getAuthedUserId: async () => mockUser?.id ?? null,
  hasBearerSecret: () => false,
}));

function mockRes() {
  return {
    statusCode: 200,
    body: undefined,
    setHeader() {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}
const progress = () => require('../progress.js').default;
const call = async (method, action, body = {}, query = {}) => {
  const res = mockRes();
  await progress()({ method, query: { action, ...query }, body }, res);
  return res;
};

const SHEET = `# Perfekt
Du [hast] zwei Jahre Englisch [gelernt]. (lernen)
Die Schüler [haben] den Text {gelesen|gelest|lesen}. (lesen)`;
const variant = (id) => ({ id, exercises: parseMarkup(SHEET).exercises });
const snapshot = (ids = ['A']) => ({ v: 1, lang: 'de', variants: ids.map(variant) });
const gaps = () => listGaps(snapshot().variants[0]).map((g) => g.gap);

const min = (n) => n * 60000;
const NOW = Date.parse('2026-12-15T10:00:00Z');
const iso = (t) => new Date(t).toISOString();

const issue = (extra = {}) => ({
  id: HW,
  title: 'Perfekt',
  due_at: iso(Date.now() + min(20)),
  settings: { mode: 'live', timeLimitMin: 20, variants: 'random', reveal: 'full', closedAt: null },
  worksheet_snapshot: snapshot(['A', 'B']),
  canceled_at: null,
  ...extra,
});

beforeEach(() => {
  mockQueries = [];
  mockRules = [];
  mockUser = { id: ME };
});

describe('правила попытки', () => {
  it('конец попытки: урок — общий конец, задание — начало + время, закрыт — не позже', () => {
    const start = new Date(NOW);
    expect(attemptDeadline(issue({ due_at: iso(NOW + min(15)) }), start)).toEqual(
      new Date(NOW + min(15))
    );
    const hw = { due_at: iso(NOW + 86400e3), settings: { mode: 'homework', timeLimitMin: 30 } };
    expect(attemptDeadline(hw, start)).toEqual(new Date(NOW + min(30)));
    expect(attemptDeadline({ ...hw, settings: { mode: 'homework' } }, start)).toBeNull();
    expect(
      attemptDeadline({ ...hw, settings: { ...hw.settings, closedAt: iso(NOW + min(5)) } }, start)
    ).toEqual(new Date(NOW + min(5)));
  });

  it('начать нельзя после урока и после закрытия; задание после срока — можно', () => {
    expect(cannotStart(issue({ due_at: iso(NOW - 1) }), NOW)).toBe('closed');
    expect(cannotStart(issue({ canceled_at: iso(NOW) }), NOW)).toBe('canceled');
    const late = { due_at: iso(NOW - 1), settings: { mode: 'homework' }, canceled_at: null };
    expect(cannotStart(late, NOW)).toBeNull();
    expect(cannotStart({ ...late, settings: { mode: 'homework', closedAt: iso(NOW) } }, NOW)).toBe(
      'closed'
    );
  });

  it('ответы: только свои пропуски, выбор — номер в пределах, текст обрезан, пустое — мимо', () => {
    const [g1, g2, g3, g4] = gaps().map((g) => g.gap);
    const { answers, dropped } = cleanAnswers(snapshot(), 'A', {
      [g1]: 'hast',
      [g2]: '   ',
      [g3]: 'x'.repeat(100),
      [g4]: 1,
      other: 'x',
    });
    expect(answers).toEqual({ [g1]: 'hast', [g3]: 'x'.repeat(60), [g4]: 1 });
    expect(dropped).toBe(1);
    expect(cleanAnswers(snapshot(), 'A', { [g4]: 7 })).toEqual({ answers: {}, dropped: 1 });
    expect(cleanAnswers(snapshot(), 'A', { [g4]: '1' }).answers).toEqual({});
    expect(cleanAnswers(snapshot(), 'Z', { [g1]: 'hast' }).answers).toEqual({});
  });
});

describe('worksheet-start (Tests 16)', () => {
  const mine = (hw = issue()) =>
    mockRules.push([/^SELECT h\.id, h\.title, h\.due_at/, () => (hw ? [hw] : [])]);
  const existing = (rows) =>
    mockRules.push([
      /^SELECT id, user_id, variant_id, option_seed/,
      () => (typeof rows === 'function' ? rows() : rows),
    ]);
  const inserts = () => mockQueries.filter((q) => /^INSERT INTO worksheet_attempts/.test(q.text));

  it('чужой или не тест — 404, без id — 400', async () => {
    mine(null);
    expect((await call('POST', 'worksheet-start', { homeworkId: HW })).statusCode).toBe(404);
    expect((await call('POST', 'worksheet-start', {})).statusCode).toBe(400);
    expect(inserts()).toHaveLength(0);
  });

  it('новая попытка: вариант, где меньше учеников, конец урока, вариант без ответов', async () => {
    const hw = issue();
    mine(hw);
    existing([]);
    mockRules.push([/GROUP BY variant_id/, () => [{ variant_id: 'A', n: 3 }]]);
    mockRules.push([
      /^INSERT INTO worksheet_attempts/,
      (v) => [
        {
          id: 'a1',
          user_id: ME,
          variant_id: v[2],
          option_seed: v[3],
          answers: {},
          started_at: v[4],
          deadline_at: v[5],
          submitted_at: null,
          away_count: 0,
        },
      ],
    ]);
    const res = await call('POST', 'worksheet-start', { homeworkId: HW });
    expect(res.statusCode).toBe(200);
    const [ins] = inserts();
    expect(ins.values[2]).toBe('B'); // у A уже трое
    expect(ins.values[5]).toBe(hw.due_at); // урок: конец попытки = общий конец
    expect(res.body.test).toMatchObject({ mode: 'live', lang: 'de', gaps: 4, reveal: 'full' });
    const text = JSON.stringify(res.body.test.view);
    expect(text).not.toMatch(/"answers"|"correct"/);
    expect(res.body.test.view.id).toBe('B');
    expect(res.body.attempt).toMatchObject({ variant: 'B', submittedAt: null, answers: {} });
  });

  it('повторный вход: та же попытка с ответами, новой не создаём', async () => {
    const [g1] = gaps().map((g) => g.gap);
    mine();
    existing([
      {
        id: 'a1',
        user_id: ME,
        variant_id: 'A',
        option_seed: 7,
        answers: { [g1]: 'hast' },
        started_at: iso(Date.now() - min(3)),
        deadline_at: iso(Date.now() + min(17)),
        submitted_at: null,
        away_count: 1,
      },
    ]);
    const res = await call('POST', 'worksheet-start', { homeworkId: HW });
    expect(inserts()).toHaveLength(0);
    expect(res.body.attempt).toMatchObject({
      variant: 'A',
      answers: { [g1]: 'hast' },
      awayCount: 1,
    });
    expect(res.body.test.view.id).toBe('A');
  });

  it('урок кончился, попытки нет — 409 closed', async () => {
    mine(issue({ due_at: iso(Date.now() - min(1)) }));
    existing([]);
    const res = await call('POST', 'worksheet-start', { homeworkId: HW });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('closed');
    expect(inserts()).toHaveLength(0);
  });

  it('время попытки вышло — сервер сдаёт сохранённое, телефону без варианта', async () => {
    const end = iso(Date.now() - min(2));
    mine();
    let submitted = null;
    mockRules.push([/^WITH upd AS/, (v) => ((submitted = v[0]), [{ user_id: ME, diamonds: 0 }])]);
    const row = {
      id: 'a1',
      user_id: ME,
      variant_id: 'A',
      option_seed: 7,
      answers: {},
      started_at: iso(Date.now() - min(30)),
      deadline_at: end,
      submitted_at: null,
      away_count: 0,
    };
    existing(() => [submitted ? { ...row, submitted_at: submitted } : row]);
    const res = await call('POST', 'worksheet-start', { homeworkId: HW });
    expect(submitted).toBe(end);
    expect(res.body.test.view).toBeNull();
  });
});

describe('worksheet-save (Tests 17)', () => {
  const mine = (hw = issue()) =>
    mockRules.push([/^SELECT h\.id, h\.title, h\.due_at/, () => (hw ? [hw] : [])]);
  const attempt = (extra = {}) => ({
    id: 'a1',
    user_id: ME,
    variant_id: 'A',
    option_seed: 7,
    answers: {},
    started_at: iso(Date.now() - min(3)),
    deadline_at: iso(Date.now() + min(17)),
    submitted_at: null,
    away_count: 0,
    ...extra,
  });
  const updates = () =>
    mockQueries.filter((q) => /^UPDATE worksheet_attempts SET answers/.test(q.text));

  it('пишет только свои пропуски, целиком', async () => {
    const [g1, , , g4] = gaps().map((g) => g.gap);
    mine();
    mockRules.push([/^SELECT id, user_id, variant_id, option_seed/, () => [attempt()]]);
    mockRules.push([/^UPDATE worksheet_attempts SET answers/, () => [{ saved_at: 'now' }]]);
    const res = await call('POST', 'worksheet-save', {
      homeworkId: HW,
      answers: { [g1]: 'hast', [g4]: 2, foreign: 'x' },
    });
    expect(res.body).toEqual({ submitted: false, savedAt: 'now', dropped: 1 });
    expect(JSON.parse(updates()[0].values[0])).toEqual({ [g1]: 'hast', [g4]: 2 });
  });

  it('тест не начат — 409; уже сдан — submitted, ничего не пишем', async () => {
    mine();
    mockRules.push([/^SELECT id, user_id, variant_id, option_seed/, () => []]);
    expect((await call('POST', 'worksheet-save', { homeworkId: HW, answers: {} })).statusCode).toBe(
      409
    );
    mockRules = [];
    mine();
    mockRules.push([
      /^SELECT id, user_id, variant_id, option_seed/,
      () => [attempt({ submitted_at: iso(Date.now()) })],
    ]);
    const res = await call('POST', 'worksheet-save', { homeworkId: HW, answers: {} });
    expect(res.body).toEqual({ submitted: true, savedAt: null });
    expect(updates()).toHaveLength(0);
  });
});

describe('сдача, выходы, пересдача (Tests 18)', () => {
  const mine = (hw = issue()) =>
    mockRules.push([/^SELECT h\.id, h\.title, h\.due_at/, () => (hw ? [hw] : [])]);
  const row = (extra = {}) => ({
    id: 'a1',
    user_id: ME,
    variant_id: 'A',
    option_seed: 7,
    answers: {},
    started_at: iso(Date.now() - min(3)),
    deadline_at: iso(Date.now() + min(17)),
    submitted_at: null,
    score: null,
    away_count: 0,
    ...extra,
  });
  const attempt = (r) =>
    mockRules.push([/^SELECT id, user_id, variant_id, option_seed/, () => [r]]);
  const submissions = () => mockQueries.filter((q) => /^WITH upd AS/.test(q.text));

  it('сдать: последние ответы, баллы, алмазы; итоги скрыты — балла не показываем', async () => {
    const [g1, g2, g3, g4] = gaps().map((g) => g.gap);
    mine(issue({ settings: { ...issue().settings, reveal: 'none' } }));
    attempt(row());
    mockRules.push([/^WITH upd AS/, () => [{ user_id: ME, diamonds: 20, first: true }]]);
    const res = await call('POST', 'worksheet-submit', {
      homeworkId: HW,
      answers: { [g1]: 'hast', [g2]: 'gelernt', [g3]: 'haben', [g4]: 0 },
    });
    expect(res.body).toMatchObject({ submitted: true, already: false, score: null, diamonds: 20 });
    const [sub] = submissions();
    expect(sub.values).toEqual(expect.arrayContaining([100])); // все 4 верно
  });

  it('пересдача: в оценке задания лучший балл, алмазы только за первую сдачу', async () => {
    mine();
    attempt(row());
    mockRules.push([/^WITH upd AS/, () => [{ user_id: ME, diamonds: 20, first: false }]]);
    const res = await call('POST', 'worksheet-submit', { homeworkId: HW, answers: {} });
    expect(res.body.diamonds).toBe(0);
    expect(submissions()[0].text).toMatch(/GREATEST\(homework_results\.score, EXCLUDED\.score\)/);
    expect(submissions()[0].text).toMatch(/ins\.first AND ins\.diamonds > 0/);
  });

  it('уже сдан (время вышло) — тот же итог, без новой записи', async () => {
    mine();
    attempt(row({ submitted_at: iso(Date.now() - min(1)), score: 75 }));
    const res = await call('POST', 'worksheet-submit', { homeworkId: HW, answers: {} });
    expect(res.body).toMatchObject({ submitted: true, already: true, score: 75 });
    expect(submissions()).toHaveLength(0);
  });

  it('выход: только при контроле выхода; счётчик — на возврате, если дольше 3 с', async () => {
    mine(issue({ settings: { ...issue().settings, exitControl: false } }));
    expect((await call('POST', 'worksheet-away', { homeworkId: HW })).body.tracked).toBe(false);
    expect(mockQueries.some((q) => /SET away_at = NOW\(\)/.test(q.text))).toBe(false);

    mockRules = [];
    mockQueries = [];
    mine(issue({ settings: { ...issue().settings, exitControl: true } }));
    await call('POST', 'worksheet-away', { homeworkId: HW });
    expect(mockQueries.some((q) => /SET away_at = NOW\(\)/.test(q.text))).toBe(true);
    mockRules.push([/^UPDATE worksheet_attempts SET away_count/, () => [{ away_count: 2 }]]);
    const back = await call('POST', 'worksheet-back', { homeworkId: HW });
    expect(back.body.awayCount).toBe(2);
    const q = mockQueries.find((x) => /SET away_count/.test(x.text));
    expect(q.values).toContain(3000);
  });

  it('замок (Tests 28): не было дольше 3 с — «вернулся» сдаёт тест, отметка ухода остаётся', async () => {
    const lock = { ...issue().settings, mode: 'live', exitControl: true, exitLock: true };
    mine(issue({ settings: lock, due_at: iso(Date.now() + min(20)) }));
    const leftAt = iso(Date.now() - 10_000);
    let reads = 0;
    mockRules.push([
      /^SELECT id, user_id, variant_id, option_seed/,
      () => [
        reads++ === 0 ? row({ away_at: leftAt }) : row({ away_at: leftAt, submitted_at: leftAt }),
      ],
    ]);
    mockRules.push([/^WITH upd AS/, () => [{ user_id: ME, diamonds: 0, first: true }]]);
    mockRules.push([
      /^UPDATE worksheet_attempts SET away_count = away_count \+ 1/,
      () => [{ away_count: 1 }],
    ]);
    const back = await call('POST', 'worksheet-back', { homeworkId: HW });
    expect(back.body).toMatchObject({ ok: true, ended: true, awayCount: 1 });
    const [sub] = submissions();
    expect(sub.values).toContain(leftAt); // сдан в момент ухода
    expect(mockQueries.some((q) => /away_at = NULL/.test(q.text))).toBe(false);

    // Вернулся за 2 с — тест идёт, отметку снимаем как обычно
    mockRules = [];
    mockQueries = [];
    mine(issue({ settings: lock, due_at: iso(Date.now() + min(20)) }));
    attempt(row({ away_at: iso(Date.now() - 2000) }));
    const quick = await call('POST', 'worksheet-back', { homeworkId: HW });
    expect(quick.body.ended).toBe(false);
    expect(submissions()).toHaveLength(0);
    expect(mockQueries.some((q) => /away_at = NULL/.test(q.text))).toBe(true);
  });

  it('замок: закрыл приложение и открыл снова — start отдаёт сданный тест с exitEnded', async () => {
    const lock = { ...issue().settings, mode: 'live', exitControl: true, exitLock: true };
    mine(issue({ settings: lock, due_at: iso(Date.now() + min(20)) }));
    const leftAt = iso(Date.now() - 60_000);
    let reads = 0;
    mockRules.push([
      /^SELECT id, user_id, variant_id, option_seed/,
      () => [
        reads++ === 0 ? row({ away_at: leftAt }) : row({ away_at: leftAt, submitted_at: leftAt }),
      ],
    ]);
    mockRules.push([/^WITH upd AS/, () => [{ user_id: ME, diamonds: 0, first: true }]]);
    const res = await call('POST', 'worksheet-start', { homeworkId: HW });
    expect(res.body.attempt).toMatchObject({ submittedAt: leftAt, exitEnded: true });
    expect(res.body.test).toMatchObject({ exitLock: true, view: null });
  });

  it('пройти ещё раз: только если разрешено, сдано и тест идёт', async () => {
    const retakes = () => mockQueries.filter((q) => /SET answers = '\{\}'::jsonb/.test(q.text));
    mine();
    attempt(row({ submitted_at: iso(Date.now()) }));
    let res = await call('POST', 'worksheet-retake', { homeworkId: HW });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('retake');

    mockRules = [];
    mine(issue({ settings: { ...issue().settings, retake: true } }));
    attempt(row());
    res = await call('POST', 'worksheet-retake', { homeworkId: HW });
    expect(res.body.error).toBe('not_submitted');

    mockRules = [];
    mockQueries = [];
    mine(issue({ settings: { ...issue().settings, retake: true } }));
    attempt(row({ submitted_at: iso(Date.now()), score: 50 }));
    mockRules.push([
      /SET answers = '\{\}'::jsonb/,
      () => [row({ answers: {}, option_seed: 9, started_at: iso(Date.now()) })],
    ]);
    res = await call('POST', 'worksheet-retake', { homeworkId: HW });
    expect(res.statusCode).toBe(200);
    expect(retakes()).toHaveLength(1);
    // У новой попытки свой разбор — снова один показ (Tests 89)
    expect(retakes()[0].text).toMatch(/review_seen_at = NULL/);
    expect(res.body.test.view.id).toBe('A');
    expect(res.body.attempt.answers).toEqual({});
  });
});

describe('результат и разбор (Tests 19)', () => {
  const mine = (hw) => mockRules.push([/^SELECT h\.id, h\.title, h\.due_at/, () => [hw]]);
  const submitted = (answers) =>
    mockRules.push([
      /^SELECT id, user_id, variant_id, option_seed/,
      () => [
        {
          id: 'a1',
          user_id: ME,
          variant_id: 'A',
          option_seed: 7,
          answers,
          started_at: iso(Date.now() - min(10)),
          deadline_at: null,
          submitted_at: iso(Date.now() - min(1)),
          score: 50,
          away_count: 0,
        },
      ],
    ]);
  const homeworkSettings = (reveal) => ({
    mode: 'homework',
    timeLimitMin: null,
    reveal,
    closedAt: null,
  });
  // Первая выдача разбора ставит review_seen_at (Tests 89)
  const firstView = (first = true) =>
    mockRules.push([/SET review_seen_at = NOW\(\)/, () => (first ? [{ id: 'a1' }] : [])]);

  it('балл и разбор: предложение как в тесте, в пропуске ответ, верный ответ и вердикт', async () => {
    const [g1, g2, , g4] = gaps().map((g) => g.gap);
    mine(issue({ settings: homeworkSettings('full'), worksheet_snapshot: snapshot() }));
    submitted({ [g1]: 'hast', [g2]: 'gelernd', [g4]: 1 });
    mockRules.push([/FROM homework_results/, () => [{ late: false, diamonds: 20, score: 50 }]]);
    firstView();
    const res = await call('GET', 'worksheet-result', {}, { homeworkId: HW });
    expect(res.body).toMatchObject({
      hidden: false,
      score: 50,
      diamonds: 20,
      maxPoints: 4,
      reviewSeen: false,
    });
    const parts = res.body.review.exercises[0].items.flatMap((i) => i.parts).filter((p) => p.gap);
    expect(parts.map((p) => [p.number, p.given, p.answer, p.verdict])).toEqual([
      [1, 'hast', 'hast', 'correct'],
      [2, 'gelernd', 'gelernt', 'wrong'],
      [3, null, 'haben', 'none'],
      [4, 'gelest', 'gelesen', 'wrong'],
    ]);
    expect(res.body.review.exercises[0].items[0].parts[0]).toBe('Du ');
  });

  it('разбор один раз (Tests 89): второй вход — балл без разбора', async () => {
    mine(issue({ settings: homeworkSettings('full'), worksheet_snapshot: snapshot() }));
    submitted({});
    firstView(false);
    const res = await call('GET', 'worksheet-result', {}, { homeworkId: HW });
    expect(res.body).toMatchObject({ hidden: false, score: 50, review: null, reviewSeen: true });
    expect(res.body.maxPoints).toBe(4);
    expect(res.body.mediaBaseUrl).toBeNull();
  });

  it('только балл; «итоги после срока» — до срока ничего, после — только балл', async () => {
    mine(issue({ settings: homeworkSettings('score'), worksheet_snapshot: snapshot() }));
    submitted({});
    let res = await call('GET', 'worksheet-result', {}, { homeworkId: HW });
    expect(res.body).toMatchObject({ hidden: false, score: 50, review: null });

    mockRules = [];
    const hw = issue({ settings: homeworkSettings('none'), worksheet_snapshot: snapshot() });
    mine({ ...hw, due_at: iso(Date.now() + 86400e3) });
    submitted({});
    res = await call('GET', 'worksheet-result', {}, { homeworkId: HW });
    expect(res.body).toMatchObject({ hidden: true, score: null, review: null });
    expect(res.body.showAt).toBeTruthy();

    mockRules = [];
    mine({ ...hw, due_at: iso(Date.now() - 1000) });
    submitted({});
    firstView();
    res = await call('GET', 'worksheet-result', {}, { homeworkId: HW });
    expect(res.body).toMatchObject({ hidden: false, score: 50, review: null, reviewSeen: false });
    expect(mockQueries.some((q) => /review_seen_at/.test(q.text))).toBe(false);
  });

  it('не сдан — 409', async () => {
    mine(issue());
    mockRules.push([/^SELECT id, user_id, variant_id, option_seed/, () => []]);
    expect((await call('GET', 'worksheet-result', {}, { homeworkId: HW })).statusCode).toBe(409);
  });
});

describe('совместимость: банк и сборка только новому приложению (Tests 31)', () => {
  const ORDER_EX = {
    id: 'e9',
    title: 'Собери',
    mode: 'order',
    items: [{ id: 'i9', kind: 'order', prompt: 'Я дома.', words: ['Ich', 'bin', 'zu', 'Hause.'] }],
  };
  const v2 = () => {
    const snap = snapshot(['A']);
    snap.variants[0].exercises.push(JSON.parse(JSON.stringify(ORDER_EX)));
    return snap;
  };
  const mine = (hw) => mockRules.push([/^SELECT h\.id, h\.title, h\.due_at/, () => [hw]]);

  it('старое приложение (без v: 2) — 426 update на start и result', async () => {
    mine(issue({ worksheet_snapshot: v2() }));
    const res = await call('POST', 'worksheet-start', { homeworkId: HW });
    expect(res.statusCode).toBe(426);
    expect(res.body.error).toBe('update');
    const r = await call('GET', 'worksheet-result', {}, { homeworkId: HW });
    expect(r.statusCode).toBe(426);
    expect(mockQueries.some((q) => /INSERT INTO worksheet_attempts/.test(q.text))).toBe(false);
  });

  it('v: 2 — тест открывается; вопросов = пропуски + предложения', async () => {
    mine(issue({ worksheet_snapshot: v2() }));
    mockRules.push([
      /^SELECT id, user_id, variant_id, option_seed/,
      () => [
        {
          id: 'a1',
          user_id: ME,
          variant_id: 'A',
          option_seed: 5,
          answers: {},
          started_at: iso(Date.now()),
          deadline_at: null,
          submitted_at: null,
          away_count: 0,
        },
      ],
    ]);
    const res = await call('POST', 'worksheet-start', { homeworkId: HW, v: 2 });
    expect(res.statusCode).toBe(200);
    expect(res.body.test.gaps).toBe(5);
    expect(res.body.test.view.exercises[1]).toMatchObject({ mode: 'order' });
  });

  it('тест без банка и сборки старому приложению открывается как раньше', async () => {
    mine(issue());
    mockRules.push([/^SELECT id, user_id, variant_id, option_seed/, () => []]);
    mockRules.push([/GROUP BY variant_id/, () => []]);
    const res = await call('POST', 'worksheet-start', { homeworkId: HW });
    expect(res.statusCode).not.toBe(426);
  });

  it('my-homework: 6 — все, 5 — без текста, 4 — ещё без картинок, 2 — ещё без аудио, 1 — ещё без новых способов, без флага — без тестов', async () => {
    const query = async (q) => {
      mockQueries = [];
      await call('GET', 'my-homework', {}, q);
      const found = mockQueries.find((x) => /kind <> 'worksheet'/.test(x.text));
      const i = found.values.findIndex((v) => typeof v === 'boolean');
      return found.values.slice(i, i + 15);
    };
    const levelOf = async (q) => (await query(q)).filter((v) => typeof v === 'boolean');
    const paths = async (q) => (await query(q)).filter((v) => typeof v === 'string');
    expect(await levelOf({ worksheets: '6' })).toEqual([true, true, true, true, true]);
    expect(await levelOf({ worksheets: '5' })).toEqual([false, true, true, true, true]);
    expect(await levelOf({ worksheets: '4' })).toEqual([false, false, true, true, true]);
    expect(await levelOf({ worksheets: '3' })).toEqual([false, false, false, true, true]);
    expect(await levelOf({ worksheets: '2' })).toEqual([false, false, false, true, true]);
    expect(await levelOf({ worksheets: '1' })).toEqual([false, false, false, false, true]);
    expect(await levelOf({})).toEqual([false, false, false, false, false]);
    const TEXT = expect.stringContaining('@.text');
    const IMG = expect.stringContaining('image');
    const AUDIO = expect.stringContaining('audio');
    const MODES = expect.stringContaining('order');
    expect(await paths({ worksheets: '5' })).toEqual([
      TEXT,
      IMG,
      TEXT,
      AUDIO,
      IMG,
      TEXT,
      MODES,
      AUDIO,
      IMG,
      TEXT,
    ]);
  });
});

describe('аудио: подготовка до старта (Tests 58)', () => {
  const KEY = 's/0b6f2a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b.mp3';
  const KEY2 = 's/1b6f2a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b.m4a';
  const withAudio = () => {
    const snap = snapshot(['A', 'B']);
    snap.variants[0].exercises[0].audio = { key: KEY, durationSec: 90, plays: 2, script: 'secret' };
    snap.variants[1].exercises[0].audio = { key: KEY, durationSec: 90, plays: 2 };
    snap.variants[1].exercises.push({
      ...snap.variants[1].exercises[0],
      id: 'eX',
      audio: { key: KEY2, durationSec: 30, plays: null },
    });
    return snap;
  };
  const mine = (hw) => mockRules.push([/^SELECT h\.id, h\.title, h\.due_at/, () => [hw]]);

  it('worksheet-prepare: файлы всех вариантов без повторов и без текста, попытки нет', async () => {
    mine(issue({ worksheet_snapshot: withAudio() }));
    const res = await call('POST', 'worksheet-prepare', { homeworkId: HW, v: 4 });
    expect(res.statusCode).toBe(200);
    expect(res.body.files).toEqual([
      { key: KEY, durationSec: 90 },
      { key: KEY2, durationSec: 30 },
    ]);
    expect(JSON.stringify(res.body)).not.toContain('secret');
    expect(res.body).toHaveProperty('baseUrl');
    expect(mockQueries.some((q) => /INSERT INTO worksheet_attempts/.test(q.text))).toBe(false);
  });

  const attemptRow = (extra = {}) => ({
    id: 'a1',
    user_id: ME,
    variant_id: 'A',
    option_seed: 5,
    answers: {},
    started_at: iso(Date.now()),
    deadline_at: iso(Date.now() + min(10)),
    submitted_at: null,
    away_count: 0,
    plays: {},
    ...extra,
  });
  const exA = () => withAudio().variants[0].exercises[0].id;

  it('worksheet-play: +1 с лимитом из задания, ответ — сколько осталось', async () => {
    mine(issue({ worksheet_snapshot: withAudio() }));
    mockRules.push([/^SELECT id, user_id, variant_id, option_seed/, () => [attemptRow()]]);
    mockRules.push([/^UPDATE worksheet_attempts SET plays/, () => [{ n: 1 }]]);
    const res = await call('POST', 'worksheet-play', { homeworkId: HW, exerciseId: exA(), v: 4 });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ played: 1, left: 1 });
    const upd = mockQueries.find((q) => /^UPDATE worksheet_attempts SET plays/.test(q.text));
    expect(upd.values).toContain(2);
    expect(upd.values).toContain(exA());
  });

  it('worksheet-play: лимит исчерпан → 409 no_plays; чужое задание → 404; liveOnly → 403', async () => {
    mine(issue({ worksheet_snapshot: withAudio() }));
    mockRules.push([/^SELECT id, user_id, variant_id, option_seed/, () => [attemptRow()]]);
    mockRules.push([/^UPDATE worksheet_attempts SET plays/, () => []]);
    let res = await call('POST', 'worksheet-play', { homeworkId: HW, exerciseId: exA(), v: 4 });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('no_plays');

    res = await call('POST', 'worksheet-play', { homeworkId: HW, exerciseId: 'nope', v: 4 });
    expect(res.statusCode).toBe(404);

    const live = withAudio();
    live.variants[0].exercises[0].audio.liveOnly = true;
    mockRules.unshift([
      /^SELECT h\.id, h\.title, h\.due_at/,
      () => [issue({ worksheet_snapshot: live })],
    ]);
    res = await call('POST', 'worksheet-play', { homeworkId: HW, exerciseId: exA(), v: 4 });
    expect(res.statusCode).toBe(403);
  });

  it('worksheet-play: без ограничения — left null; сданный тест → 409', async () => {
    const snap = withAudio();
    snap.variants[0].exercises[0].audio.plays = null;
    mine(issue({ worksheet_snapshot: snap }));
    mockRules.push([/^SELECT id, user_id, variant_id, option_seed/, () => [attemptRow()]]);
    mockRules.push([/^UPDATE worksheet_attempts SET plays/, () => [{ n: 7 }]]);
    const res = await call('POST', 'worksheet-play', { homeworkId: HW, exerciseId: exA(), v: 4 });
    expect(res.body).toEqual({ played: 7, left: null });

    mockRules = [];
    mine(issue({ worksheet_snapshot: snap }));
    mockRules.push([
      /^SELECT id, user_id, variant_id, option_seed/,
      () => [attemptRow({ submitted_at: iso(Date.now()) })],
    ]);
    const done = await call('POST', 'worksheet-play', { homeworkId: HW, exerciseId: exA(), v: 4 });
    expect(done.statusCode).toBe(409);
    expect(done.body.error).toBe('submitted');
  });

  it('попытка отдаёт счётчик plays', async () => {
    mine(issue({ worksheet_snapshot: withAudio() }));
    mockRules.push([
      /^SELECT id, user_id, variant_id, option_seed/,
      () => [attemptRow({ plays: { [exA()]: 1 } })],
    ]);
    const res = await call('POST', 'worksheet-start', { homeworkId: HW, v: 4 });
    expect(res.statusCode).toBe(200);
    expect(res.body.attempt.plays).toEqual({ [exA()]: 1 });
    expect(res.body.test.view.exercises[0].audio).toMatchObject({ key: KEY, plays: 2 });
  });

  it('приложение без аудио (v < 4) — 426 на prepare и start', async () => {
    mine(issue({ worksheet_snapshot: withAudio() }));
    expect((await call('POST', 'worksheet-prepare', { homeworkId: HW, v: 3 })).statusCode).toBe(
      426
    );
    mine(issue({ worksheet_snapshot: withAudio() }));
    expect((await call('POST', 'worksheet-start', { homeworkId: HW, v: 3 })).statusCode).toBe(426);
  });
});
