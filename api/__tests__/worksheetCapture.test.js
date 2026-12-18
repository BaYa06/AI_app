/** Счётчик скриншотов теста (plan/new/test_builder.md, этап 17, Tests 88) */
import { describe, expect, it } from '@jest/globals';
import { worksheetCapture } from '../_handlers/worksheet/student.js';

const ME = '11111111-1111-4111-8111-111111111111';
const HW = '22222222-2222-4222-8222-222222222222';

function fakeSql({ hw = true, attempt = true } = {}) {
  const calls = [];
  const sql = (strings, ...values) => {
    const text = strings.join('?');
    calls.push({ text, values });
    if (/FROM homework h/.test(text)) {
      return Promise.resolve(hw ? [{ id: HW, settings: {}, worksheet_snapshot: null }] : []);
    }
    if (/UPDATE worksheet_attempts SET captures/.test(text)) {
      return Promise.resolve(attempt ? [{ captures: 3 }] : []);
    }
    return Promise.resolve([]);
  };
  return { sql, calls };
}

describe('worksheetCapture', () => {
  it('+1 к попытке ученика, сданной тоже (скриншот разбора)', async () => {
    const { sql, calls } = fakeSql();
    expect(await worksheetCapture(sql, ME, { homeworkId: HW })).toEqual({ captures: 3 });
    const update = calls.find((c) => /SET captures = captures \+ 1/.test(c.text));
    expect(update).toBeTruthy();
    expect(update.text).not.toMatch(/submitted_at IS NULL/);
    expect(update.values).toEqual([HW, ME]);
  });

  it('попытки нет — 409 no_attempt', async () => {
    const { sql } = fakeSql({ attempt: false });
    await expect(worksheetCapture(sql, ME, { homeworkId: HW })).rejects.toMatchObject({
      status: 409,
      message: 'no_attempt',
    });
  });

  it('чужой тест — 404, без homeworkId — 400', async () => {
    await expect(
      worksheetCapture(fakeSql({ hw: false }).sql, ME, { homeworkId: HW })
    ).rejects.toMatchObject({ status: 404 });
    await expect(worksheetCapture(fakeSql().sql, ME, {})).rejects.toMatchObject({ status: 400 });
  });
});
