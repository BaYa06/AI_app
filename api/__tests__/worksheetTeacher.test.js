/**
 * Тесты с пропусками — сервер учителя (plan/new/test_builder.md, этап 2).
 * SQL здесь не выполняется (подставной `sql`, как в homework.test.js) — проверяем код вокруг него:
 * чужой курс → 403/404 и ни одной записи; кривые данные → 400; конфликт версий → 409.
 */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';

import { listGaps, parseMarkup } from '../_worksheet/model.js';

const ME = '11111111-1111-4111-8111-111111111111';
const COURSE = '33333333-3333-4333-8333-333333333333';
const OTHER_COURSE = '77777777-7777-4777-8777-777777777777';
const WS = '88888888-8888-4888-8888-888888888888';

let mockQueries = [];
let mockRules = [];
function mockSql(strings, ...values) {
  const text = strings.join('?').replace(/\s+/g, ' ').trim();
  mockQueries.push({ text, values });
  const rule = mockRules.find(([re]) => re.test(text));
  return Promise.resolve(rule ? rule[1](values) : []);
}
let mockUser = null;
const mockSent = [];

jest.mock('@neondatabase/serverless', () => ({ neon: () => mockSql }));
jest.mock('../_db-init.js', () => ({ ensureDatabaseInitialized: async () => {} }));
jest.mock('../_realtime.js', () => ({ notifyCoursesChanged: async () => {} }));
jest.mock('../_log.js', () => ({
  log: { error: () => {}, warn: () => {}, info: () => {}, debug: () => {} },
}));
jest.mock('../_auth.js', () => ({
  getAuthedUser: async () => mockUser,
  getAuthedUserId: async () => mockUser?.id ?? null,
  hasBearerSecret: () => false,
}));
jest.mock('../push.js', () => ({
  sendNotification: async (_sql, userId, type, data) => {
    mockSent.push({ userId, type, data });
    return { ok: true };
  },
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
    end() {
      return this;
    },
  };
}

const writes = () =>
  mockQueries.filter((q) => /^(WITH .*INSERT|INSERT|UPDATE|DELETE)\b/i.test(q.text));
const teacher = () => require('../teacher.js').default;
const call = async (method, action, body = {}, query = {}) => {
  const res = mockRes();
  await teacher()({ method, query: { action, ...query }, body }, res);
  return res;
};

const SHEET = `# Perfekt
Du [hast] zwei Jahre Englisch [gelernt]. (lernen)
Die Schüler [haben] den Text {gelesen|gelest|lesen}. (lesen)`;

const content = () => ({
  v: 1,
  lang: 'de',
  variants: [{ id: 'A', exercises: parseMarkup(SHEET).exercises }],
});

const row = (extra = {}) => ({
  id: WS,
  course_id: COURSE,
  title: 'Perfekt с haben',
  content: content(),
  version: 3,
  source: 'manual',
  created_at: '2026-12-15T10:00:00Z',
  updated_at: '2026-12-15T10:00:00Z',
  ...extra,
});

/** Курс COURSE — мой; тест WS — в нём */
function iOwn(ws = row()) {
  mockRules.push([
    /^SELECT id FROM courses WHERE id = \?::uuid AND user_id = \?::uuid/,
    (v) => (v[0] === COURSE ? [{ id: COURSE }] : []),
  ]);
  mockRules.push([/^SELECT w\.\* FROM worksheets w/, (v) => (v[1] === WS && ws ? [ws] : [])]);
}

beforeEach(() => {
  mockQueries = [];
  mockRules = [];
  mockSent.length = 0;
  mockUser = { id: ME };
});

describe('worksheet-create', () => {
  it('без входа — 401', async () => {
    mockUser = null;
    expect((await call('POST', 'worksheet-create', {})).statusCode).toBe(401);
  });

  it('проверяет название, язык и источник', async () => {
    iOwn();
    const base = { courseId: COURSE, title: 'Тест', lang: 'de' };
    expect((await call('POST', 'worksheet-create', { ...base, title: '  ' })).body.reason).toBe(
      'title'
    );
    expect(
      (await call('POST', 'worksheet-create', { ...base, title: 'x'.repeat(81) })).body.reason
    ).toBe('title');
    expect((await call('POST', 'worksheet-create', { ...base, lang: 'fr' })).body.reason).toBe(
      'lang'
    );
    expect((await call('POST', 'worksheet-create', { ...base, source: 'ai' })).body.reason).toBe(
      'source'
    );
    expect(writes()).toHaveLength(0);
  });

  it('чужой курс — 403 и ничего не пишет', async () => {
    iOwn();
    const res = await call('POST', 'worksheet-create', {
      courseId: OTHER_COURSE,
      title: 'T',
      lang: 'en',
    });
    expect(res.statusCode).toBe(403);
    expect(writes()).toHaveLength(0);
  });

  it('из разметки: упражнения в варианте A, битые строки — в markupErrors, сводка пишется', async () => {
    iOwn();
    mockRules.push([
      /^INSERT INTO worksheets/,
      (v) => [row({ content: JSON.parse(v[3]), version: 1 })],
    ]);
    const res = await call('POST', 'worksheet-create', {
      courseId: COURSE,
      title: 'Perfekt с haben',
      lang: 'de',
      source: 'paste',
      markup: `${SHEET}\nKaputt [ohne Ende.`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.markupErrors.map((e) => e.code)).toEqual(['unclosed']);
    const ins = writes()[0];
    const saved = JSON.parse(ins.values[3]);
    expect(saved.lang).toBe('de');
    expect(saved.variants[0].exercises[0].items).toHaveLength(2);
    expect(JSON.parse(ins.values[4])).toMatchObject({ variants: 1, gaps: 4, write: 3, choice: 1 });
    expect(res.body.worksheet.errors).toEqual([]);
  });
});

describe('worksheet-save', () => {
  it('чужой или удалённый тест — 404', async () => {
    iOwn(null);
    const res = await call('POST', 'worksheet-save', { id: WS, version: 3, content: content() });
    expect(res.statusCode).toBe(404);
    expect(writes()).toHaveLength(0);
  });

  it('повреждённый документ и смена языка — 400', async () => {
    iOwn();
    const bad = await call('POST', 'worksheet-save', {
      id: WS,
      version: 3,
      content: { lang: 'de', variants: [{}] },
    });
    expect(bad.body.reason).toBe('content');
    const en = { ...content(), lang: 'en' };
    expect(
      (await call('POST', 'worksheet-save', { id: WS, version: 3, content: en })).body.reason
    ).toBe('lang');
    expect(writes()).toHaveLength(0);
  });

  it('слишком большой документ — 400', async () => {
    iOwn();
    const c = content();
    c.variants[0].exercises[0].instruction = 'x'.repeat(600 * 1024);
    expect(
      (await call('POST', 'worksheet-save', { id: WS, version: 3, content: c })).body.reason
    ).toBe('size');
  });

  it('черновик с ошибками сохраняется, ошибки возвращаются', async () => {
    iOwn();
    mockRules.push([/^UPDATE worksheets SET content/, () => [row({ version: 4 })]]);
    const c = content();
    const choice = listGaps(c.variants[0]).find((g) => g.gap.kind === 'choice').gap;
    choice.correct = 9;
    const res = await call('POST', 'worksheet-save', { id: WS, version: 3, content: c });
    expect(res.statusCode).toBe(200);
    expect(res.body.version).toBe(4);
    expect(res.body.errors.map((e) => e.code)).toEqual(['no_correct']);
    // версия — условие UPDATE
    expect(writes()[0].text).toMatch(/WHERE id = \?::uuid AND version = \? AND deleted_at IS NULL/);
    expect(writes()[0].values).toContain(3);
  });

  it('чужая версия — 409 с текущей', async () => {
    iOwn();
    mockRules.push([/^SELECT version FROM worksheets/, () => [{ version: 5 }]]);
    const res = await call('POST', 'worksheet-save', { id: WS, version: 3, content: content() });
    expect(res.statusCode).toBe(409);
    expect(res.body).toMatchObject({ reason: 'version', version: 5 });
  });
});

describe('worksheet-copy-variant', () => {
  it('копирует A в B с новыми id и пишет с проверкой версии', async () => {
    iOwn();
    mockRules.push([
      /^UPDATE worksheets SET content/,
      (v) => [row({ content: JSON.parse(v[0]), version: 4 })],
    ]);
    const res = await call('POST', 'worksheet-copy-variant', { id: WS, version: 3, from: 'A' });
    expect(res.statusCode).toBe(200);
    expect(res.body.variantId).toBe('B');
    const [a, b] = res.body.content.variants;
    const idsA = listGaps(a).map((g) => g.gap.gap);
    const idsB = listGaps(b).map((g) => g.gap.gap);
    expect(idsB).toHaveLength(idsA.length);
    expect(idsB.some((id) => idsA.includes(id))).toBe(false);
  });

  it('устаревшая версия — 409 без записи', async () => {
    iOwn();
    const res = await call('POST', 'worksheet-copy-variant', { id: WS, version: 2, from: 'A' });
    expect(res.statusCode).toBe(409);
    expect(writes()).toHaveLength(0);
  });

  it('нет такого варианта — 400', async () => {
    iOwn();
    expect(
      (await call('POST', 'worksheet-copy-variant', { id: WS, version: 3, from: 'C' })).body.reason
    ).toBe('variant');
  });
});

describe('worksheet-duplicate и worksheet-delete', () => {
  it('копия в чужой курс — 403', async () => {
    iOwn();
    const res = await call('POST', 'worksheet-duplicate', { id: WS, courseId: OTHER_COURSE });
    expect(res.statusCode).toBe(403);
    expect(writes()).toHaveLength(0);
  });

  it('копия получает «(копия)» и тот же документ', async () => {
    iOwn();
    mockRules.push([/^INSERT INTO worksheets/, (v) => [row({ title: v[2], version: 1 })]]);
    const res = await call('POST', 'worksheet-duplicate', { id: WS });
    expect(res.body.worksheet.title).toBe('Perfekt с haben (копия)');
  });

  it('удаление чужого — 404, своего — мягкое', async () => {
    iOwn(null);
    expect((await call('POST', 'worksheet-delete', { id: WS })).statusCode).toBe(404);
    mockRules = [];
    iOwn();
    expect((await call('POST', 'worksheet-delete', { id: WS })).body).toEqual({ ok: true });
    expect(writes()[0].text).toMatch(/^UPDATE worksheets SET deleted_at = NOW\(\)/);
  });
});

describe('worksheet-list и worksheet-get', () => {
  it('чужой курс в фильтре — 403', async () => {
    iOwn();
    expect((await call('GET', 'worksheet-list', {}, { courseId: OTHER_COURSE })).statusCode).toBe(
      403
    );
  });

  it('статус последней выдачи: черновик, урок идёт, задание просрочено', async () => {
    iOwn();
    const future = new Date(Date.now() + 3600e3).toISOString();
    const past = new Date(Date.now() - 3600e3).toISOString();
    mockRules.push([
      /FROM worksheets w JOIN courses c/,
      () => [
        { id: 'w1', title: 'Черновик', homework_id: null },
        {
          id: 'w2',
          title: 'Урок',
          homework_id: 'h2',
          settings: { mode: 'live' },
          due_at: future,
          assigned: 18,
          submitted: 20,
        },
        {
          id: 'w3',
          title: 'Дома',
          homework_id: 'h3',
          settings: { mode: 'homework' },
          due_at: past,
          assigned: 12,
          submitted: 7,
          avg_score: 81,
        },
      ],
    ]);
    const res = await call('GET', 'worksheet-list', {}, {});
    const list = res.body.worksheets;
    expect(list[0].issue).toBeNull();
    expect(list[1].issue).toMatchObject({ mode: 'live', status: 'running', submitted: 18 });
    expect(list[2].issue).toMatchObject({
      mode: 'homework',
      status: 'overdue',
      submitted: 7,
      avgScore: 81,
    });
  });

  it('get возвращает документ и ошибки validate', async () => {
    iOwn();
    const res = await call('GET', 'worksheet-get', {}, { id: WS });
    expect(res.body.worksheet).toMatchObject({ id: WS, version: 3, errors: [], issues: [] });
  });
});

describe('worksheet-assign', () => {
  const STUDENT = '22222222-2222-4222-8222-222222222222';
  const inserted = () => writes().find((q) => /^INSERT INTO homework \(/.test(q.text));

  it('тест с ошибками выдать нельзя', async () => {
    const c = content();
    listGaps(c.variants[0])[0].gap.answers = [];
    iOwn(row({ content: c }));
    const res = await call('POST', 'worksheet-assign', {
      worksheetId: WS,
      mode: 'live',
      timeLimitMin: 10,
    });
    expect(res.statusCode).toBe(400);
    expect(res.body.reason).toBe('content');
    expect(res.body.errors.map((e) => e.code)).toEqual(['no_answer']);
    expect(writes()).toHaveLength(0);
  });

  it('на уроке без времени — 400', async () => {
    iOwn();
    const res = await call('POST', 'worksheet-assign', { worksheetId: WS, mode: 'live' });
    expect(res.body.reason).toBe('timeLimitMin');
    expect(writes()).toHaveLength(0);
  });

  it('чужой тест — 404, ученик не из курса — 400', async () => {
    iOwn(null);
    expect(
      (await call('POST', 'worksheet-assign', { worksheetId: WS, mode: 'live', timeLimitMin: 10 }))
        .statusCode
    ).toBe(404);
    mockRules = [];
    iOwn();
    mockRules.push([/^SELECT COUNT\(\*\)::int AS n FROM course_members/, () => [{ n: 0 }]]);
    const res = await call('POST', 'worksheet-assign', {
      worksheetId: WS,
      mode: 'live',
      timeLimitMin: 10,
      userIds: [STUDENT],
    });
    expect(res.body.reason).toBe('userIds');
    expect(writes()).toHaveLength(0);
  });

  it('урок на 10 минут: задание kind worksheet со снимком, общий конец, без push', async () => {
    iOwn();
    mockRules.push([/^INSERT INTO homework \(/, (v) => [{ id: 'hw1', due_at: v[3] }]]);
    const before = Date.now();
    const res = await call('POST', 'worksheet-assign', {
      worksheetId: WS,
      mode: 'live',
      timeLimitMin: 10,
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.homework).toMatchObject({ id: 'hw1', mode: 'live' });

    const ins = inserted();
    expect(ins.text).toMatch(/'\{\}'::uuid\[\], 'worksheet'/);
    const due = Date.parse(ins.values[3]);
    expect(due - before).toBeGreaterThanOrEqual(10 * 60000);
    expect(due - before).toBeLessThan(10 * 60000 + 5000);
    expect(JSON.parse(ins.values[6])).toEqual(content());
    expect(JSON.parse(ins.values[7])).toMatchObject({
      mode: 'live',
      timeLimitMin: 10,
      closedAt: null,
    });
    expect(mockSent).toHaveLength(0);
  });

  it('задание выбранным ученикам: assign_all = false и список кому', async () => {
    iOwn();
    mockRules.push([/^SELECT COUNT\(\*\)::int AS n FROM course_members/, () => [{ n: 1 }]]);
    mockRules.push([/^INSERT INTO homework \(/, (v) => [{ id: 'hw2', due_at: v[3] }]]);
    const dueAt = new Date(Date.now() + 2 * 86400e3).toISOString();
    const res = await call('POST', 'worksheet-assign', {
      worksheetId: WS,
      dueAt,
      timeLimitMin: 35,
      userIds: [STUDENT, STUDENT],
    });
    expect(res.statusCode).toBe(200);
    expect(inserted().values[4]).toBe(false);
    const assignees = writes().find((q) => /^INSERT INTO homework_assignees/.test(q.text));
    expect(assignees.values).toContainEqual([STUDENT]);
  });
});

describe('защита старых мест (Tests 6)', () => {
  const HW = '66666666-6666-4666-8666-666666666666';
  const STUDENT = '22222222-2222-4222-8222-222222222222';
  const ownHw = (extra) =>
    mockRules.push([
      /^SELECT h\.\*, COALESCE\(u\.display_name/,
      () => [{ id: HW, course_id: COURSE, ...extra }],
    ]);

  it('homework-list учителя не показывает тесты', async () => {
    iOwn();
    await call('GET', 'homework-list', {}, { courseId: COURSE });
    const list = mockQueries.find((q) => /FROM homework h WHERE h\.course_id/.test(q.text));
    expect(list.text).toMatch(/AND h\.kind <> 'worksheet'/);
  });

  it('статус, выгрузка и «Напомнить» по тесту — 400 worksheet, без записей', async () => {
    ownHw({ kind: 'worksheet', settings: { mode: 'homework' } });
    expect((await call('GET', 'homework-status', {}, { homeworkId: HW })).body.reason).toBe(
      'worksheet'
    );
    expect((await call('GET', 'homework-export', {}, { homeworkId: HW })).body.reason).toBe(
      'worksheet'
    );
    const remind = await call('POST', 'homework-remind', { homeworkId: HW, userIds: [STUDENT] });
    expect(remind.body.reason).toBe('worksheet');
    expect(writes()).toHaveLength(0);
    expect(mockSent).toHaveLength(0);
  });

  it('перенос срока: тест на уроке — нельзя, тест-задание — можно', async () => {
    const dueAt = new Date(Date.now() + 86400e3).toISOString();
    ownHw({ kind: 'worksheet', settings: { mode: 'live' } });
    expect((await call('POST', 'homework-due', { homeworkId: HW, dueAt })).body.reason).toBe(
      'worksheet'
    );
    expect(writes()).toHaveLength(0);

    mockRules = [];
    ownHw({ kind: 'worksheet', settings: { mode: 'homework' } });
    mockRules.push([/^UPDATE homework SET due_at/, () => [{ due_at: dueAt }]]);
    expect((await call('POST', 'homework-due', { homeworkId: HW, dueAt })).body).toEqual({
      ok: true,
      dueAt,
    });
  });

  it('ученик, пуши и карточка ученика пропускают тесты (до Tests 15)', () => {
    const count = (file) =>
      (
        fs
          .readFileSync(path.resolve(process.cwd(), 'api', file), 'utf8')
          .match(/kind <> 'worksheet'/g) || []
      ).length;
    expect(count('_handlers/homework/student.js')).toBe(1); // my-homework и session-complete
    expect(count('push/_arbiter.js')).toBe(1); // «Завтра срок»
    expect(count('push/_teacherCron.js')).toBe(3); // готовность, «все сдали», «открой юнит»
    expect(count('_handlers/teacher/roster.js')).toBe(1);
  });
});
