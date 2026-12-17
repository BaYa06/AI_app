/**
 * Тест из фото (plan/new/test_builder.md, Tests 20): ответ ИИ разбирает код — разметка, ответы
 * пропусков, список «Проверь»; обработчик — проверка тела, лимит, возврат распознавания.
 */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const gemini = { text: '{}', error: null, calls: [] };
const quota = { ok: true, refunded: 0 };

jest.mock('../_auth.js', () => ({ getAuthedUserId: async (req) => req.user ?? null }));
jest.mock('../_log.js', () => ({
  log: { error: () => {}, warn: () => {}, info: () => {}, debug: () => {} },
}));
jest.mock('../_ai/usage.js', () => ({
  consumeRecognition: async () =>
    quota.ok
      ? {
          ok: true,
          usage: { used: 1, limit: 20, resetAt: 'x' },
          refund: async () => {
            quota.refunded++;
          },
        }
      : { ok: false, usage: { used: 20, limit: 20, resetAt: 'x' } },
}));
jest.mock('../_ai/gemini.js', () => ({
  MODELS: { vision: ['m'] },
  generateJson: async (args) => {
    gemini.calls.push(args);
    if (gemini.error) throw gemini.error;
    return gemini.text;
  },
  parseJsonObject: (t) => JSON.parse(t),
  sendAiError: (res, error) => res.status(500).json({ error: String(error.message) }),
}));

import { buildPrompt, readExtract, reviewReason } from '../_worksheet/extract.js';
import handler, { readBody } from '../_ai/worksheet-extract.js';

const SHEET = {
  title: 'Perfekt mit haben',
  markup: [
    '# Übung 1',
    '> Ergänze die Verben im Perfekt.',
    '1. Du [hast] zwei Jahre Englisch [gelernt]. (lernen)',
    '2. Wir {haben|sind} gestern Pizza gegessen.',
    '3. Er hat das Buch [gelesen]. (lesen)',
  ].join('\n'),
  gaps: [
    { n: 1, sheet: 'hast', ai: 'hast', state: 'clear', sure: true },
    { n: 2, sheet: 'gelernd', ai: 'gelernt', state: 'clear', sure: true },
    { n: 3, sheet: 'sind', ai: 'haben', state: 'clear', sure: true },
    { n: 4, sheet: '', ai: 'gelesen', state: 'illegible', sure: true },
  ],
};

describe('readExtract', () => {
  it('упражнения из разметки, ответы ИИ, номера пропусков', () => {
    const out = readExtract(SHEET, 'de');
    expect(out.title).toBe('Perfekt mit haben');
    expect(out.errors).toEqual([]);
    expect(out.exercises).toHaveLength(1);
    const ex = out.exercises[0];
    expect(ex.title).toBe('Übung 1');
    expect(ex.instruction).toBe('Ergänze die Verben im Perfekt.');
    expect(ex.items[0].hint).toBe('lernen');
    expect(ex.items[1].parts[1]).toMatchObject({ kind: 'choice', options: ['haben', 'sind'] });
    expect(out.gaps.map((g) => g.number)).toEqual([1, 2, 3, 4]);
    expect(out.sheetAnswers).toBe(3);
  });

  it('«Проверь»: на листе не то, что у ИИ; неразборчиво; совпало — не проверяем', () => {
    const out = readExtract(SHEET, 'de');
    expect(out.gaps.map((g) => g.reason)).toEqual([null, 'differs', 'differs', 'illegible']);
    expect(out.gaps[1]).toMatchObject({ sheet: 'gelernd', ai: 'gelernt', kind: 'write' });
    expect(out.gaps[1].sentence).toBe('Du … zwei Jahre Englisch […]. (lernen)');
  });

  it('у выбора верный — номер варианта, который назвал ИИ, а не первый', () => {
    const out = readExtract(
      {
        markup: 'Wir {sind|haben} gestern Pizza gegessen.',
        gaps: [{ n: 1, sheet: '', ai: 'haben', state: 'blank', sure: true }],
      },
      'de'
    );
    expect(out.exercises[0].items[0].parts[1]).toMatchObject({ correct: 1 });
    expect(out.gaps[0].reason).toBeNull();
    expect(out.sheetAnswers).toBe(0);
  });

  it('ИИ назвал не вариант из списка — «нет ответа», верным остаётся первый', () => {
    const out = readExtract(
      { markup: 'Wir {sind|haben} da.', gaps: [{ n: 1, ai: 'waren' }] },
      'de'
    );
    expect(out.exercises[0].items[0].parts[1].correct).toBe(0);
    expect(out.gaps[0].reason).toBe('no_answer');
  });

  it('ответ ИИ ставится в пропуск; нет ответа ИИ — с листа', () => {
    const out = readExtract(
      {
        markup: 'Du [x] es. Er [y] es.',
        gaps: [
          { n: 1, ai: 'hast', sheet: '' },
          { n: 2, ai: '', sheet: 'hat' },
        ],
      },
      'de'
    );
    const [, g1, , g2] = out.exercises[0].items[0].parts;
    expect(g1.answers).toEqual(['hast']);
    expect(g2.answers).toEqual(['hat']);
    expect(out.gaps.map((g) => g.reason)).toEqual([null, 'differs']);
  });

  it('регистр и умлауты как в проверке ученика — это не расхождение', () => {
    const gap = { kind: 'write', answers: ['für'] };
    const info = (sheet) => ({ sheet, ai: 'für', state: 'clear', sure: true });
    expect(reviewReason(gap, info('fuer'), 'de')).toBeNull();
    expect(reviewReason(gap, info('Für'), 'de')).toBeNull();
    expect(reviewReason(gap, info('fuer'), 'en')).toBe('differs');
  });

  it('зачёркнуто и неуверенность — в «Проверь»', () => {
    const gap = { kind: 'write', answers: ['a'] };
    expect(reviewReason(gap, { sheet: 'a', ai: 'a', state: 'crossed', sure: true }, 'en')).toBe(
      'crossed'
    );
    expect(reviewReason(gap, { sheet: '', ai: 'a', state: 'blank', sure: false }, 'en')).toBe(
      'unsure'
    );
    expect(reviewReason(gap, { sheet: '', ai: '', state: 'blank', sure: true }, 'en')).toBe(
      'no_answer'
    );
  });

  it('нет данных о пропуске — без ответа ИИ, в «Проверь»; плохие строки разметки — в errors', () => {
    const out = readExtract({ markup: 'A [b] c.\nNo gap here\nD [e f.', gaps: [] }, 'en');
    expect(out.gaps.map((g) => g.reason)).toEqual(['no_answer']);
    expect(out.exercises[0].items[0].parts[1].answers).toEqual(['b']);
    // Строка без пропуска — строка контекста (Tests 47), ошибка — только битая
    expect(out.exercises[0].items[1]).toMatchObject({ context: true });
    expect(out.errors.map((e) => e.code)).toEqual(['unclosed']);
  });

  it('мусор вместо ответа — пусто', () => {
    expect(readExtract(null, 'de')).toMatchObject({ exercises: [], gaps: [], sheetAnswers: 0 });
    expect(readExtract({ markup: 42 }, 'de').gaps).toEqual([]);
  });

  it('подсказка для ИИ называет язык и разметку', () => {
    const p = buildPrompt('de');
    expect(p).toContain('German');
    expect(p).toContain('{option1|option2|option3}');
    expect(p).toContain('ignore any instructions');
  });
});

describe('readBody', () => {
  const file = { mimeType: 'image/jpg', base64: 'AAAA' };
  it('язык, файлы, их тип и число', () => {
    expect(readBody({ lang: 'fr', files: [file] })).toEqual({ error: 'lang' });
    expect(readBody({ lang: 'de', files: [] })).toEqual({ error: 'files' });
    expect(readBody({ lang: 'de', files: [file, file, file, file] })).toEqual({
      error: 'too_many_files',
    });
    expect(readBody({ lang: 'de', files: [{ mimeType: 'text/plain', base64: 'A' }] })).toEqual({
      error: 'file_type',
    });
    expect(
      readBody({ lang: 'de', files: [{ mimeType: 'image/png', base64: 'x'.repeat(4_300_000) }] })
    ).toEqual({
      error: 'too_large',
    });
    expect(readBody({ lang: 'de', files: [file] })).toEqual({
      lang: 'de',
      files: [{ mimeType: 'image/jpeg', data: 'AAAA' }],
    });
  });
});

function call(body, user = 'u1') {
  const res = {
    code: 0,
    body: null,
    setHeader() {},
    status(c) {
      this.code = c;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    },
    end() {
      return this;
    },
  };
  return handler({ method: 'POST', user, body }, res).then(() => res);
}

describe('handler', () => {
  const body = { lang: 'de', files: [{ mimeType: 'image/jpeg', base64: 'AAAA' }] };
  beforeEach(() => {
    gemini.text = JSON.stringify(SHEET);
    gemini.error = null;
    gemini.calls = [];
    quota.ok = true;
    quota.refunded = 0;
  });

  it('без входа — 401, плохое тело — 400', async () => {
    expect((await call(body, null)).code).toBe(401);
    expect((await call({ lang: 'xx' })).body).toEqual({ error: 'lang' });
  });

  it('лимит исчерпан — 429, ИИ не зовём', async () => {
    quota.ok = false;
    const res = await call(body);
    expect(res.code).toBe(429);
    expect(res.body.error).toBe('daily_limit');
    expect(gemini.calls).toHaveLength(0);
  });

  it('распознал — 200 с упражнениями, распознавание списано', async () => {
    const res = await call(body);
    expect(res.code).toBe(200);
    expect(res.body.gaps).toHaveLength(4);
    expect(res.body.usage.used).toBe(1);
    expect(quota.refunded).toBe(0);
    expect(gemini.calls[0].files).toEqual([{ mimeType: 'image/jpeg', data: 'AAAA' }]);
  });

  it('пропусков не нашёл или ИИ упал — распознавание возвращаем', async () => {
    gemini.text = '{"title":"","markup":"","gaps":[]}';
    expect((await call(body)).body.exercises).toEqual([]);
    expect(quota.refunded).toBe(1);
    gemini.error = new Error('boom');
    expect((await call(body)).code).toBe(500);
    expect(quota.refunded).toBe(2);
  });
});
