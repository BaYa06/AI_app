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
  // Курсы выдачи (Tests 26): мои — только COURSE
  mockRules.push([
    /^SELECT c\.id, c\.timezone/,
    (v) =>
      v[0]
        .filter((id) => id === COURSE)
        .map((id) => ({ id, timezone: 'Asia/Bishkek', teacher: 'Айгуль' })),
  ]);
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

  it('из фото: готовые упражнения встают в вариант A как есть (пустой ответ — ошибка, но черновик)', async () => {
    iOwn();
    mockRules.push([
      /^INSERT INTO worksheets/,
      (v) => [row({ content: JSON.parse(v[3]), version: 1 })],
    ]);
    const exercises = [
      {
        id: 'e1',
        title: 'Übung 1',
        instruction: '',
        defaultKind: 'write',
        items: [{ id: 'i1', parts: ['Du ', { gap: 'g1', kind: 'write', answers: [] }, ' es.'] }],
      },
    ];
    const res = await call('POST', 'worksheet-create', {
      courseId: COURSE,
      title: 'Из фото',
      lang: 'de',
      source: 'photo',
      exercises,
    });
    expect(res.statusCode).toBe(200);
    const ins = writes()[0];
    expect(JSON.parse(ins.values[3]).variants[0].exercises).toEqual(exercises);
    expect(ins.values[5]).toBe('photo');
    expect(res.body.worksheet.errors.map((e) => e.code)).toEqual(['no_answer']);
  });

  it('упражнения битые или вместе с разметкой — 400 content', async () => {
    iOwn();
    const base = { courseId: COURSE, title: 'T', lang: 'de', source: 'photo' };
    for (const extra of [
      { exercises: [{ items: [{}] }] },
      { exercises: 'x' },
      { exercises: [], markup: 'A [b].' },
    ]) {
      const res = await call('POST', 'worksheet-create', { ...base, ...extra });
      expect(res.statusCode).toBe(400);
      expect(res.body.reason).toBe('content');
    }
    expect(writes()).toHaveLength(0);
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
      /FROM worksheets w LEFT JOIN courses c/,
      () => [
        { id: 'w1', title: 'Черновик', groups: null, course_id: null },
        {
          id: 'w2',
          title: 'Урок',
          groups: [
            {
              homework_id: 'h2',
              course_id: COURSE,
              course_title: 'A2',
              settings: { mode: 'live' },
              due_at: future,
              assigned: 18,
              submitted: 20,
            },
          ],
        },
        {
          id: 'w3',
          title: 'Дома',
          groups: [
            {
              homework_id: 'h3',
              course_id: OTHER_COURSE,
              course_title: 'B1',
              settings: { mode: 'homework' },
              due_at: past,
              assigned: 12,
              submitted: 7,
              avg_score: 81,
            },
          ],
        },
      ],
    ]);
    const res = await call('GET', 'worksheet-list', {}, {});
    const list = res.body.worksheets;
    expect(list[0].issue).toBeNull();
    expect(list[0].courseId).toBeNull();
    expect(list[0].tags).toEqual([]);
    expect(list[1].issue).toMatchObject({ mode: 'live', status: 'running', submitted: 18 });
    expect(list[2].issue).toMatchObject({
      mode: 'homework',
      status: 'overdue',
      submitted: 7,
      avgScore: 81,
      courseTitle: 'B1',
    });
    // «Мои тесты»: только свои, не по курсу
    const q = mockQueries.find((x) => /FROM worksheets w LEFT JOIN courses c/.test(x.text));
    expect(q.text).toMatch(/WHERE w\.created_by = \?::uuid/);
  });

  it('в курсе: issue — выдача этому курсу, groups — по всем курсам', async () => {
    const { listRowJson } = require('../_handlers/worksheet/teacher.js');
    const g = (id, course, created) => ({
      homework_id: id,
      course_id: course,
      course_title: course === COURSE ? 'A2' : 'B1',
      settings: { mode: 'homework' },
      due_at: new Date(Date.now() + 3600e3).toISOString(),
      issued_at: created,
    });
    const r = {
      id: WS,
      title: 'T',
      course_id: null,
      groups: [g('h-b1', OTHER_COURSE, '2026-12-15'), g('h-a2', COURSE, '2026-12-14')],
    };
    expect(listRowJson(r).issue.homeworkId).toBe('h-b1');
    expect(listRowJson(r, COURSE).issue.homeworkId).toBe('h-a2');
    expect(listRowJson(r, COURSE).groups.map((x) => x.courseTitle)).toEqual(['B1', 'A2']);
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

  it('аудио «На уроке включаю сам» — на дом нельзя (Tests 61)', async () => {
    const c = content();
    c.variants[0].exercises[0].audio = {
      key: 's/0b6f2a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b.mp3',
      durationSec: 60,
      plays: 2,
      liveOnly: true,
    };
    iOwn(row({ content: c }));
    const res = await call('POST', 'worksheet-assign', {
      worksheetId: WS,
      mode: 'homework',
      dueAt: new Date(Date.now() + 2 * 86400e3).toISOString(),
    });
    expect(res.statusCode).toBe(400);
    expect(res.body.reason).toBe('liveOnly');
    expect(writes()).toHaveLength(0);
  });

  it('worksheet-get отдаёт адрес файлов R2', async () => {
    const prev = process.env.R2_PUBLIC_URL;
    process.env.R2_PUBLIC_URL = 'https://img.example/';
    iOwn();
    const res = await call('GET', 'worksheet-get', {}, { id: WS });
    expect(res.body.worksheet.mediaBaseUrl).toBe('https://img.example');
    process.env.R2_PUBLIC_URL = prev;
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

  it('урок на 10 минут: задание kind worksheet со снимком, общий конец, push «Тест на уроке»', async () => {
    iOwn();
    mockRules.push([/^INSERT INTO homework \(/, (v) => [{ id: 'hw1', due_at: v[3] }]]);
    mockRules.push([/^SELECT user_id FROM \(/, () => [{ user_id: STUDENT }]]);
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
    expect(mockSent).toEqual([
      {
        userId: STUDENT,
        type: 'worksheet_assigned',
        data: expect.objectContaining({
          mode: 'live',
          minutes: 10,
          count: 4,
          dueText: null,
          newApp: false,
          unit: 'gap',
        }),
      },
    ]);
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

  it('пуши учителю и карточка ученика пропускают тесты; ученику тест — только по worksheets=1', () => {
    const count = (file) =>
      (
        fs
          .readFileSync(path.resolve(process.cwd(), 'api', file), 'utf8')
          .match(/kind <> 'worksheet'/g) || []
      ).length;
    expect(count('_handlers/homework/student.js')).toBe(1); // старое приложение (Tests 15)
    expect(count('push/_arbiter.js')).toBe(0); // «Завтра срок» тесту — worksheet_due (Tests 15)
    expect(count('push/_teacherCron.js')).toBe(3); // готовность, «все сдали», «открой юнит»
    expect(count('_handlers/teacher/roster.js')).toBe(1);
  });
});

describe('итоги и управление (Tests 7)', () => {
  const HW = '66666666-6666-4666-8666-666666666666';
  const S1 = '22222222-2222-4222-8222-222222222222';
  const S2 = '99999999-9999-4999-8999-999999999999';
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  const gapIds = () => listGaps(content().variants[0]).map((g) => g.gap.gap);

  const issue = (extra = {}) => ({
    id: HW,
    worksheet_id: WS,
    title: 'Perfekt с haben',
    kind: 'worksheet',
    due_at: new Date(Date.now() + 10 * 60000).toISOString(),
    created_at: ago(5),
    canceled_at: null,
    settings: { mode: 'live', timeLimitMin: 15, closedAt: null },
    worksheet_snapshot: content(),
    ...extra,
  });
  const ownIssue = (hw = issue()) =>
    mockRules.push([/^SELECT h\.\* FROM homework h JOIN courses c/, () => (hw ? [hw] : [])]);
  const openAttempts = (rows) =>
    mockRules.push([
      /^SELECT id, user_id, variant_id, answers, started_at, deadline_at, submitted_at, away_at FROM worksheet_attempts WHERE homework_id = \?::uuid AND submitted_at IS NULL/,
      () => rows,
    ]);
  const submissions = () =>
    writes().filter((q) => /^WITH upd AS \( UPDATE worksheet_attempts/.test(q.text));

  it('чужой или не тест — 404', async () => {
    ownIssue(null);
    expect((await call('GET', 'worksheet-results', {}, { homeworkId: HW })).statusCode).toBe(404);
  });

  it('урок кончился: попытка сдаётся сама в момент конца, без опоздания, с алмазами', async () => {
    const [g1] = gapIds();
    const end = ago(1);
    ownIssue(issue({ due_at: end }));
    openAttempts([
      {
        id: 'a1',
        user_id: S1,
        variant_id: 'A',
        answers: { [g1]: 'hast' },
        deadline_at: null,
        submitted_at: null,
      },
    ]);
    mockRules.push([/^WITH upd AS/, () => [{ user_id: S1, diamonds: 20 }]]);
    await call('GET', 'worksheet-results', {}, { homeworkId: HW });
    const [sub] = submissions();
    expect(sub.values[0]).toBe(new Date(end).toISOString());
    expect(sub.values).toEqual(expect.arrayContaining([false, 25, 20])); // не опоздал, 1 из 4 = 25 %, алмазы
  });

  it('монитор: статусы, заполнено N из M, средний балл и «где ошибаются»', async () => {
    const [g1, g2, g3, g4] = gapIds();
    ownIssue();
    openAttempts([]);
    mockRules.push([
      /FROM \(\?\) s JOIN users u/,
      () => [
        {
          user_id: S1,
          name: 'Айгерим',
          id: 'a1',
          variant_id: 'A',
          answers: { [g1]: 'hast', [g2]: 'gelernt', [g3]: 'haben', [g4]: 1 },
          started_at: ago(12),
          submitted_at: ago(2),
          score: 75,
          points: '3.0',
          away_count: 1,
        },
        {
          user_id: S2,
          name: 'Данияр',
          id: 'a2',
          variant_id: 'A',
          answers: { [g1]: 'hast' },
          started_at: ago(3),
          submitted_at: null,
          away_at: ago(0),
        },
        { user_id: 'u3', name: 'Камила', id: null },
      ],
    ]);
    const res = await call('GET', 'worksheet-results', {}, { homeworkId: HW });
    expect(res.statusCode).toBe(200);
    expect(res.body.issue).toMatchObject({ mode: 'live', status: 'running', timeLimitMin: 15 });
    expect(res.body.totals).toEqual({
      assigned: 3,
      submitted: 1,
      writing: 1,
      notStarted: 1,
      avgScore: 75,
    });
    expect(res.body.students[0]).toMatchObject({
      status: 'submitted',
      filled: 4,
      total: 4,
      score: 75,
      points: 3,
      minutes: 10,
      awayCount: 1,
    });
    expect(res.body.students[1]).toMatchObject({
      status: 'writing',
      filled: 1,
      total: 4,
      score: null,
      away: true,
    });
    expect(res.body.students[2]).toMatchObject({
      status: 'not_started',
      variant: null,
      total: null,
    });
    expect(res.body.gaps[0]).toMatchObject({
      number: 4,
      errorPct: 100,
      topWrong: { text: 'gelest', count: 1 },
    });
  });

  it('выгрузка в Excel: тот же расчёт итогов, файл с именем теста, чужой — 404', async () => {
    ownIssue(null);
    expect((await call('GET', 'worksheet-export', {}, { homeworkId: HW })).statusCode).toBe(404);
    expect((await call('GET', 'worksheet-export', {}, { homeworkId: 'x' })).statusCode).toBe(400);
    mockRules = [];
    ownIssue();
    openAttempts([]);
    mockRules.push([
      /^SELECT title, timezone FROM courses/,
      () => [{ title: 'Немецкий A2', timezone: 'Asia/Bishkek' }],
    ]);
    mockRules.push([
      /FROM \(\?\) s JOIN users u/,
      () => [{ user_id: S1, name: 'Айгерим', id: null }],
    ]);
    const res = await call('GET', 'worksheet-export', {}, { homeworkId: HW });
    expect(res.statusCode).toBe(200);
    expect(res.body.filename).toBe('Тест — Немецкий A2 — Perfekt с haben.xlsx');
    expect(res.body.base64.length).toBeGreaterThan(100);
    expect(writes()).toHaveLength(0);
  });

  it('засчитать всем: сначала расчёт без записей, потом снимок с условием и пересчёт', async () => {
    const [g1, g2] = gapIds();
    ownIssue(issue({ settings: { mode: 'homework' } }));
    openAttempts([]);
    mockRules.push([
      /submitted_at IS NOT NULL/,
      () => [
        {
          id: 'a1',
          user_id: S1,
          variant_id: 'A',
          answers: { [g1]: 'hast', [g2]: 'gelernet' },
          submitted_at: ago(1),
        },
      ],
    ]);
    const preview = await call('POST', 'worksheet-accept', {
      homeworkId: HW,
      gapId: g2,
      answer: 'gelernet',
    });
    expect(preview.body).toMatchObject({ applied: false, affected: 1 });
    expect(preview.body.changes[0]).toMatchObject({ oldScore: 25, score: 50 });
    expect(writes()).toHaveLength(0);

    mockRules.push([/^UPDATE homework SET worksheet_snapshot/, () => [{ id: HW }]]);
    const applied = await call('POST', 'worksheet-accept', {
      homeworkId: HW,
      gapId: g2,
      answer: 'gelernet',
      apply: true,
    });
    expect(applied.body).toMatchObject({ applied: true, affected: 1 });
    const [snap, att, result] = writes();
    expect(snap.text).toMatch(/AND worksheet_snapshot = \?::jsonb/);
    expect(JSON.parse(snap.values[0]).variants[0].exercises[0].items[0].parts[3].accepted).toEqual([
      'gelernet',
    ]);
    expect(att.text).toMatch(/^UPDATE worksheet_attempts SET score/);
    expect(result.text).toMatch(/^UPDATE homework_results SET score/);
  });

  it('засчитать всем: параллельная правка снимка — 409; уже верный ответ — 400', async () => {
    const [g1] = gapIds();
    ownIssue();
    openAttempts([]);
    const res = await call('POST', 'worksheet-accept', {
      homeworkId: HW,
      gapId: g1,
      answer: 'hat',
      apply: true,
    });
    expect(res.statusCode).toBe(409);
    expect(
      (await call('POST', 'worksheet-accept', { homeworkId: HW, gapId: g1, answer: 'Hast' })).body
        .reason
    ).toBe('already');
  });

  it('закончить для всех: закрывает и сдаёт тех, кто пишет; второй раз — 409', async () => {
    ownIssue();
    openAttempts([
      {
        id: 'a2',
        user_id: S2,
        variant_id: 'A',
        answers: {},
        deadline_at: null,
        submitted_at: null,
      },
    ]);
    mockRules.push([/^UPDATE homework SET settings/, (v) => [{ settings: JSON.parse(v[0]) }]]);
    mockRules.push([/^WITH upd AS/, () => [{ user_id: S2, diamonds: 0 }]]);
    const res = await call('POST', 'worksheet-close', { homeworkId: HW });
    expect(res.body).toMatchObject({ submittedNow: 1 });
    expect(submissions()).toHaveLength(1);

    mockRules = [];
    ownIssue(issue({ settings: { mode: 'live', closedAt: ago(1) } }));
    expect((await call('POST', 'worksheet-close', { homeworkId: HW })).statusCode).toBe(409);
  });

  it('+N минут: только урок, только идущий, 1–60 минут', async () => {
    ownIssue(issue({ settings: { mode: 'homework' } }));
    expect(
      (await call('POST', 'worksheet-extend', { homeworkId: HW, minutes: 5 })).body.reason
    ).toBe('mode');
    mockRules = [];
    ownIssue(issue({ due_at: ago(1) }));
    expect(
      (await call('POST', 'worksheet-extend', { homeworkId: HW, minutes: 5 })).statusCode
    ).toBe(409);
    expect(
      (await call('POST', 'worksheet-extend', { homeworkId: HW, minutes: 61 })).body.reason
    ).toBe('minutes');
    expect(writes()).toHaveLength(0);

    mockRules = [];
    ownIssue();
    mockRules.push([/^UPDATE homework SET due_at = due_at \+/, () => [{ due_at: 'later' }]]);
    const ok = await call('POST', 'worksheet-extend', { homeworkId: HW, minutes: 5 });
    expect(ok.body).toEqual({ dueAt: 'later' });
    expect(writes().map((q) => q.text.slice(0, 40))).toEqual([
      'UPDATE homework SET due_at = due_at + (?',
      'UPDATE worksheet_attempts SET deadline_a',
    ]);
  });

  it('ответы ученика: верный ответ, ответ ученика текстом и вердикт', async () => {
    const [g1, , , g4] = gapIds();
    ownIssue();
    openAttempts([]);
    mockRules.push([
      /^SELECT id, user_id, variant_id, answers, started_at, deadline_at, submitted_at, score, away_count/,
      () => [
        {
          id: 'a1',
          user_id: S1,
          variant_id: 'A',
          answers: { [g1]: 'hat', [g4]: 2 },
          submitted_at: ago(1),
          score: 0,
        },
      ],
    ]);
    const res = await call('GET', 'worksheet-attempt', {}, { homeworkId: HW, studentId: S1 });
    const gaps = res.body.attempt.gaps;
    expect(gaps[0]).toMatchObject({ answer: 'hast', given: 'hat', verdict: 'wrong', points: 0 });
    expect(gaps[1]).toMatchObject({ given: null, verdict: 'none' });
    expect(gaps[3]).toMatchObject({
      kind: 'choice',
      answer: 'gelesen',
      given: 'lesen',
      verdict: 'wrong',
    });
  });
});

describe('«Мои тесты» (Tests 24, 26)', () => {
  const STUDENT2 = '99999999-9999-4999-8999-999999999999';
  const homeworkInserts = () => writes().filter((q) => /^INSERT INTO homework \(/.test(q.text));

  it('тест без курса и с метками; плохие метки — 400', async () => {
    mockRules.push([
      /^INSERT INTO worksheets/,
      (v) => [row({ course_id: v[0], tags: v[6], content: JSON.parse(v[3]), version: 1 })],
    ]);
    const res = await call('POST', 'worksheet-create', {
      title: 'Perfekt',
      lang: 'de',
      tags: [' A2 ', 'a2', 'Perfekt', ''],
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.worksheet.courseId).toBeNull();
    expect(res.body.worksheet.tags).toEqual(['A2', 'Perfekt']);
    // курс не проверяли — его нет
    expect(mockQueries.some((q) => /FROM courses/.test(q.text))).toBe(false);

    const bad = await call('POST', 'worksheet-create', {
      title: 'T',
      lang: 'de',
      tags: ['x'.repeat(25)],
    });
    expect(bad.body.reason).toBe('tags');
  });

  it('метки сохраняются вместе с документом', async () => {
    iOwn();
    mockRules.push([/^UPDATE worksheets SET content/, () => [{ version: 4, updated_at: 'now' }]]);
    const res = await call('POST', 'worksheet-save', {
      id: WS,
      version: 3,
      content: content(),
      tags: ['A2', 'контрольная'],
    });
    expect(res.statusCode).toBe(200);
    const upd = writes().find((q) => /^UPDATE worksheets SET content/.test(q.text));
    expect(upd.values).toContainEqual(['A2', 'контрольная']);
  });

  it('две группы сразу: у каждой своя выдача, срок и вариант', async () => {
    iOwn();
    mockRules.unshift([
      /^SELECT c\.id, c\.timezone/,
      (v) => v[0].map((id) => ({ id, timezone: 'Asia/Bishkek', teacher: 'Айгуль' })),
    ]);
    let n = 0;
    mockRules.push([/^INSERT INTO homework \(/, (v) => [{ id: `hw${++n}`, due_at: v[3] }]]);
    mockRules.push([/^SELECT user_id FROM \(/, () => [{ user_id: STUDENT2 }]]);
    const soon = new Date(Date.now() + 86400e3).toISOString();
    const later = new Date(Date.now() + 3 * 86400e3).toISOString();
    const res = await call('POST', 'worksheet-assign', {
      worksheetId: WS,
      mode: 'homework',
      timeLimitMin: 20,
      groups: [
        { courseId: COURSE, dueAt: soon },
        { courseId: OTHER_COURSE, dueAt: later },
      ],
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.homeworks.map((h) => h.courseId)).toEqual([COURSE, OTHER_COURSE]);
    const ins = homeworkInserts();
    expect(ins.map((q) => q.values[0])).toEqual([COURSE, OTHER_COURSE]);
    expect(ins.map((q) => q.values[3])).toEqual([soon, later]);
    expect(mockSent).toHaveLength(2);
  });

  it('чужой курс среди групп — 403, никому не выдаём; ученики выбраны при двух группах — 400', async () => {
    iOwn();
    const due = new Date(Date.now() + 86400e3).toISOString();
    const res = await call('POST', 'worksheet-assign', {
      worksheetId: WS,
      dueAt: due,
      groups: [{ courseId: COURSE }, { courseId: OTHER_COURSE }],
    });
    expect(res.statusCode).toBe(403);
    expect(writes()).toHaveLength(0);

    const two = await call('POST', 'worksheet-assign', {
      worksheetId: WS,
      dueAt: due,
      groups: [{ courseId: COURSE, userIds: [STUDENT2] }, { courseId: OTHER_COURSE }],
    });
    expect(two.body.reason).toBe('userIds');
    const dup = await call('POST', 'worksheet-assign', {
      worksheetId: WS,
      dueAt: due,
      groups: [{ courseId: COURSE }, { courseId: COURSE }],
    });
    expect(dup.body.reason).toBe('groups');
  });

  it('у теста без курса выдача без групп — 400 courseId; ошибка срока в одной группе — никому', async () => {
    iOwn(row({ course_id: null }));
    const due = new Date(Date.now() + 86400e3).toISOString();
    expect(
      (await call('POST', 'worksheet-assign', { worksheetId: WS, dueAt: due })).body.reason
    ).toBe('courseId');
    const res = await call('POST', 'worksheet-assign', {
      worksheetId: WS,
      dueAt: due,
      groups: [{ courseId: COURSE }, { courseId: OTHER_COURSE, dueAt: 'вчера' }],
    });
    expect(res.body).toMatchObject({ reason: 'dueAt', courseId: OTHER_COURSE });
    expect(writes()).toHaveLength(0);
  });

  it('удаление курса отвязывает его тесты, а не удаляет', async () => {
    mockRules.push([/^DELETE FROM courses/, () => [{ id: COURSE }]]);
    const res = await call('POST', 'delete-course', { courseId: COURSE });
    expect(res.statusCode).toBe(200);
    const i = mockQueries.findIndex((q) => /^UPDATE worksheets SET course_id = NULL/.test(q.text));
    const d = mockQueries.findIndex((q) => /^DELETE FROM courses/.test(q.text));
    expect(i).toBeGreaterThanOrEqual(0);
    expect(i).toBeLessThan(d);
  });
});

describe('worksheet-compare (Tests 27)', () => {
  it('плохой id — 400, чужой тест — 404, без выдач — пусто', async () => {
    expect((await call('GET', 'worksheet-compare', {}, { id: 'x' })).statusCode).toBe(400);
    expect(
      (await call('GET', 'worksheet-compare', {}, { id: '12345678-1234-4234-8234-123456789012' }))
        .statusCode
    ).toBe(404);
    iOwn();
    const res = await call('GET', 'worksheet-compare', {}, { id: WS });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ worksheet: { id: WS }, groups: [], gaps: [] });
    const q = mockQueries.find((x) => /DISTINCT ON \(h\.course_id\)/.test(x.text));
    expect(q.text).toMatch(/c\.user_id = \?::uuid/);
    expect(q.text).toMatch(/h\.canceled_at IS NULL/);
  });
});

describe('аудио «На уроке включаю сам» (Tests 63)', () => {
  it('liveAudioList: один файл — одна строка, варианты собраны; без liveOnly — нет', async () => {
    const { liveAudioList } = await import('../_handlers/worksheet/teacher.js');
    const KEY = 's/0b6f2a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b.mp3';
    const ex = (audio) => ({ id: 'e', title: 'Hören', items: [], audio });
    const snap = {
      variants: [
        {
          id: 'A',
          exercises: [ex(undefined), ex({ key: KEY, durationSec: 90, plays: 1, liveOnly: true })],
        },
        {
          id: 'B',
          exercises: [ex(undefined), ex({ key: KEY, durationSec: 90, plays: 1, liveOnly: true })],
        },
        {
          id: 'C',
          exercises: [ex({ key: KEY.replace('0b6f', '1b6f'), durationSec: 5, plays: 2 })],
        },
      ],
    };
    expect(liveAudioList(snap)).toEqual([
      { key: KEY, durationSec: 90, exercise: 2, title: 'Hören', variants: ['A', 'B'] },
    ]);
    expect(liveAudioList(null)).toEqual([]);
  });
});

describe('прослушивания в карточке ученика (Tests 64)', () => {
  it('audioListens: задания варианта ученика с аудио, liveOnly не считаем', async () => {
    const { audioListens } = await import('../_handlers/worksheet/teacher.js');
    const KEY = 's/0b6f2a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b.mp3';
    const snap = {
      variants: [
        {
          id: 'A',
          exercises: [
            { id: 'e1', title: 'Lesen', items: [] },
            { id: 'e2', title: 'Hören', items: [], audio: { key: KEY, durationSec: 9, plays: 2 } },
            {
              id: 'e3',
              title: 'Live',
              items: [],
              audio: { key: KEY, durationSec: 9, plays: 1, liveOnly: true },
            },
            { id: 'e4', title: '', items: [], audio: { key: KEY, durationSec: 9, plays: null } },
          ],
        },
      ],
    };
    expect(audioListens(snap, 'A', { e2: 2, e4: 5 })).toEqual([
      { exercise: 2, title: 'Hören', played: 2, plays: 2 },
      { exercise: 4, title: '', played: 5, plays: null },
    ]);
    expect(audioListens(snap, 'A', null)[0].played).toBe(0);
    expect(audioListens(snap, 'Z', {})).toEqual([]);
  });
});
