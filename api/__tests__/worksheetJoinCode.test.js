/** Вход в тест на уроке по коду (plan/new/test_builder.md, Tests 81) */
import { describe, expect, it } from '@jest/globals';
import { joinWorksheetByCode } from '../_handlers/worksheet/joinByCode.js';
import { parseMarkup } from '../_worksheet/model.js';

const ME = '11111111-1111-4111-8111-111111111111';
const HW = '22222222-2222-4222-8222-222222222222';
const snapshot = (markup = '# A\nIch [bin] hier.') => ({
  v: 1,
  lang: 'de',
  variants: [{ id: 'A', exercises: parseMarkup(markup, { lang: 'de' }).exercises }],
});

function fakeSql({ hw = null, member = true, submitted = false } = {}) {
  const calls = [];
  const sql = (strings, ...values) => {
    const text = strings.join('?');
    calls.push({ text, values });
    if (/FROM homework h/.test(text)) return Promise.resolve(hw ? [hw] : []);
    if (/FROM course_members/.test(text)) return Promise.resolve(member ? [{ 1: 1 }] : []);
    if (/FROM worksheet_attempts/.test(text)) {
      return Promise.resolve(submitted ? [{ submitted_at: new Date() }] : []);
    }
    return Promise.resolve([]);
  };
  return { sql, calls };
}

const lesson = (snap = snapshot()) => ({
  id: HW,
  title: 'Präteritum',
  course_id: '33333333-3333-4333-8333-333333333333',
  assign_all: true,
  worksheet_snapshot: snap,
});

describe('joinWorksheetByCode', () => {
  it('урока с таким кодом нет — null (дальше обычный ответ «код не найден»)', async () => {
    const { sql } = fakeSql();
    expect(await joinWorksheetByCode(sql, ME, '4821', 6)).toBeNull();
  });

  it('ищет только идущий урок', async () => {
    const { sql, calls } = fakeSql();
    await joinWorksheetByCode(sql, ME, '4821', 6);
    expect(calls[0].text).toMatch(/closedAt/);
    expect(calls[0].text).toMatch(/due_at > NOW\(\)/);
    expect(calls[0].text).toMatch(/canceled_at IS NULL/);
  });

  it('ученик группы, тест выдан — открыть тест', async () => {
    const { sql } = fakeSql({ hw: lesson() });
    expect(await joinWorksheetByCode(sql, ME, '4821', 6)).toEqual({
      status: 200,
      body: { kind: 'worksheet', homeworkId: HW, title: 'Präteritum', submitted: false },
    });
  });

  it('уже сдал — submitted, приложение откроет итог', async () => {
    const { sql } = fakeSql({ hw: lesson(), submitted: true });
    expect((await joinWorksheetByCode(sql, ME, '4821', 6)).body.submitted).toBe(true);
  });

  it('не в группе или тест выдан не ему — 403 not_assigned', async () => {
    const { sql } = fakeSql({ hw: lesson(), member: false });
    const r = await joinWorksheetByCode(sql, ME, '4821', 6);
    expect(r.status).toBe(403);
    expect(r.body.reason).toBe('not_assigned');
  });

  it('старое приложение (без уровня) или уровень ниже теста — 426', async () => {
    const { sql } = fakeSql({ hw: lesson() });
    expect((await joinWorksheetByCode(sql, ME, '4821', undefined)).status).toBe(426);
    const withText = lesson(snapshot('# A\n>> Anna wohnt in Berlin.\nAnna [wohnt] in Berlin.'));
    const { sql: sql2 } = fakeSql({ hw: withText });
    expect((await joinWorksheetByCode(sql2, ME, '4821', 5)).status).toBe(426);
    expect((await joinWorksheetByCode(sql2, ME, '4821', 6)).status).toBe(200);
  });
});
