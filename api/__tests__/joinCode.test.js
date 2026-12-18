/** Общий код входа экзаменов и тестов на уроке (plan/new/test_builder.md, Tests 80) */
import { describe, expect, it, jest } from '@jest/globals';
import { generateUniqueCode } from '../_joinCode.js';

function fakeSql({ examCodes = [], lessonCodes = [] }) {
  return (strings, ...values) => {
    const text = strings.join('?');
    const code = values[0];
    if (/FROM test_sessions/.test(text))
      return Promise.resolve(examCodes.includes(code) ? [{ id: 1 }] : []);
    if (/FROM homework/.test(text))
      return Promise.resolve(lessonCodes.includes(code) ? [{ id: 2 }] : []);
    return Promise.resolve([]);
  };
}

describe('generateUniqueCode', () => {
  it('не выдаёт код, занятый экзаменом или идущим уроком-тестом', async () => {
    const spy = jest.spyOn(Math, 'random');
    // Math.random → 1000 (занят экзаменом), 1001 (занят уроком), 1002
    spy
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(1 / 9000 + 1e-9)
      .mockReturnValueOnce(2 / 9000 + 1e-9);
    const code = await generateUniqueCode(fakeSql({ examCodes: ['1000'], lessonCodes: ['1001'] }));
    expect(code).toBe('1002');
    spy.mockRestore();
  });

  it('урок-тест ищется только среди идущих', async () => {
    const texts = [];
    const sql = (strings, ...values) => {
      texts.push(strings.join('?'));
      return Promise.resolve([]);
    };
    await generateUniqueCode(sql);
    const lesson = texts.find((t) => /FROM homework/.test(t));
    expect(lesson).toMatch(/canceled_at IS NULL/);
    expect(lesson).toMatch(/closedAt/);
    expect(lesson).toMatch(/due_at > NOW\(\)/);
  });
});
