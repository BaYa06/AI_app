/**
 * «Ученики × наборы» (plan/new/web_redesign.md, WebUI 10). SQL не выполняется: подставной `sql`
 * отвечает по тексту запроса — проверяем права, пустые случаи и форму ответа.
 */
import { describe, expect, it } from '@jest/globals';
import { courseProgressMatrix, progressMatrixBody } from '../_handlers/teacher/stats.js';

const ME = '11111111-1111-4111-8111-111111111111';
const COURSE = '33333333-3333-4333-8333-333333333333';

function fakeSql(rules) {
  const queries = [];
  const sql = (strings, ...values) => {
    const text = strings.join('?').replace(/\s+/g, ' ').trim();
    queries.push(text);
    const rule = rules.find(([re]) => re.test(text));
    return Promise.resolve(rule ? rule[1](values) : []);
  };
  return { sql, queries };
}

function fakeRes() {
  const res = { statusCode: 0, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
}

const OWNER = [/FROM courses WHERE id/, () => [{ id: COURSE }]];

describe('course-progress-matrix', () => {
  it('без courseId — 400, чужой курс — 403', async () => {
    const res = fakeRes();
    await courseProgressMatrix({ query: {} }, res, fakeSql([]).sql, ME);
    expect(res.statusCode).toBe(400);
    const res2 = fakeRes();
    await courseProgressMatrix({ query: { courseId: COURSE } }, res2, fakeSql([]).sql, ME);
    expect(res2.statusCode).toBe(403);
  });

  it('нет наборов — ячейки не запрашиваем', async () => {
    const { sql, queries } = fakeSql([
      OWNER,
      [/FROM course_members cm JOIN users/, () => [{ id: 'u1', name: 'Аня', avatar_key: null }]],
    ]);
    const res = fakeRes();
    await courseProgressMatrix({ query: { courseId: COURSE } }, res, sql, ME);
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ ok: true, sets: [], cells: [] });
    expect(res.body.students).toHaveLength(1);
    expect(queries.some((q) => q.includes('FROM card_progress'))).toBe(false);
  });

  it('наборы, ученики и ячейки одним ответом', async () => {
    const { sql } = fakeSql([
      OWNER,
      [
        /WITH course_sets/,
        () => [
          {
            id: 's1',
            title: 'Свой',
            kind: 0,
            total: '10',
            book_title: null,
            unit_number: null,
            unit_open: null,
          },
          {
            id: 's2',
            title: 'Module 1',
            kind: 1,
            total: 20,
            book_title: 'Spotlight 7',
            unit_number: 1,
            unit_open: true,
          },
        ],
      ],
      [
        /FROM course_members cm JOIN users/,
        () => [{ id: 'u1', name: 'Аня', avatar_key: 'a/1.jpg' }],
      ],
      [/FROM card_progress/, () => [{ user_id: 'u1', set_id: 's1', seen: '10' }]],
    ]);
    const res = fakeRes();
    await courseProgressMatrix({ query: { courseId: COURSE } }, res, sql, ME);
    expect(res.body.sets[1]).toEqual({
      setId: 's2',
      title: 'Module 1',
      totalCards: 20,
      isOfficial: true,
      bookTitle: 'Spotlight 7',
      unitNumber: 1,
      unitOpen: true,
    });
    expect(res.body.students).toEqual([{ id: 'u1', name: 'Аня', avatarKey: 'a/1.jpg' }]);
    expect(res.body.cells).toEqual([{ studentId: 'u1', setId: 's1', seen: 10 }]);
  });

  it('пустые ячейки отбрасываются', () => {
    expect(progressMatrixBody([], [], [{ user_id: 'u', set_id: 's', seen: 0 }]).cells).toEqual([]);
  });
});
