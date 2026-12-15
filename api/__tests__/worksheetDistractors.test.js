/**
 * «Подобрать неверные (ИИ)» (plan/new/test_builder.md, Tests 22): код отбрасывает верный ответ,
 * повторы и уже стоящие варианты; обработчик — проверка тела и часовой лимит.
 */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const gemini = { text: '[]', error: null, calls: [] };
const db = { limitHit: false };

jest.mock('../_auth.js', () => ({ getAuthedUserId: async (req) => req.user ?? null }));
jest.mock('../_log.js', () => ({
  log: { error: () => {}, warn: () => {}, info: () => {}, debug: () => {} },
}));
jest.mock('../_sql.js', () => ({
  createSql: () => async (strings) =>
    strings.join('').includes('INSERT INTO api_rate_limits') && db.limitHit
      ? []
      : [{ attempts: 1 }],
}));
jest.mock('../_ai/gemini.js', () => ({
  MODELS: { text: ['m'] },
  generateJson: async (args) => {
    gemini.calls.push(args);
    if (gemini.error) throw gemini.error;
    return gemini.text;
  },
  parseJsonArray: (t) => JSON.parse(t),
  sendAiError: (res) => res.status(429).json({ error: 'ai_busy' }),
}));

import { buildPrompt, pickDistractors } from '../_worksheet/distractors.js';
import handler, { readBody } from '../_ai/worksheet-distractors.js';

describe('pickDistractors', () => {
  it('три неверных, без верного ответа (с учётом умлаутов и регистра) и повторов', () => {
    expect(
      pickDistractors(['Gelesen', 'gelest', 'gelest', 'gelesst', ' lesen ', 'las'], {
        answer: 'gelesen',
        lang: 'de',
      })
    ).toEqual(['gelest', 'gelesst', 'lesen']);
    expect(pickDistractors(['fuer', 'fur', 'vor'], { answer: 'für', lang: 'de' })).toEqual([
      'fur',
      'vor',
    ]);
  });

  it('варианты, что уже стоят, не повторяет; пустые, длинные и со скобками разметки — нет', () => {
    expect(
      pickDistractors(
        ['gelest', '', 'x'.repeat(61), 'a|b', '[x]', 'gelasen', 42, { text: 'lesen' }],
        {
          answer: 'gelesen',
          existing: ['gelest'],
          lang: 'de',
        }
      )
    ).toEqual(['gelasen', 'lesen']);
  });

  it('мусор — пусто', () => {
    expect(pickDistractors(null, { answer: 'a', lang: 'en' })).toEqual([]);
  });

  it('подсказка с предложением, ответом и словом из скобок', () => {
    const p = buildPrompt({
      lang: 'de',
      sentence: 'Ich habe das Buch ___.',
      answer: 'gelesen',
      hint: 'lesen',
    });
    expect(p).toContain('German');
    expect(p).toContain('Ich habe das Buch ___.');
    expect(p).toContain('Correct answer: gelesen');
    expect(p).toContain('Base word given to the student: lesen');
  });
});

describe('readBody', () => {
  const ok = { lang: 'de', sentence: 'Ich habe ___.', answer: 'gelesen' };
  it('язык, предложение с ___, ответ, подсказка', () => {
    expect(readBody({ ...ok, lang: 'fr' })).toEqual({ error: 'lang' });
    expect(readBody({ ...ok, sentence: 'Ich habe.' })).toEqual({ error: 'sentence' });
    expect(readBody({ ...ok, answer: ' ' })).toEqual({ error: 'answer' });
    expect(readBody({ ...ok, hint: 'x'.repeat(61) })).toEqual({ error: 'hint' });
    expect(readBody({ ...ok, existing: ['a', 1] })).toEqual({
      ...ok,
      hint: null,
      existing: ['a'],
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
  const body = { lang: 'de', sentence: 'Ich habe das Buch ___.', answer: 'gelesen' };
  beforeEach(() => {
    gemini.text = '["gelest","gelesen","gelesst","lesen"]';
    gemini.error = null;
    gemini.calls = [];
    db.limitHit = false;
  });

  it('без входа — 401, плохое тело — 400', async () => {
    expect((await call(body, null)).code).toBe(401);
    expect((await call({ ...body, sentence: 'x' })).body).toEqual({ error: 'sentence' });
  });

  it('лимит в час — 429, ИИ не зовём', async () => {
    db.limitHit = true;
    const res = await call(body);
    expect(res.code).toBe(429);
    expect(res.body.error).toBe('hourly_limit');
    expect(gemini.calls).toHaveLength(0);
  });

  it('варианты проверены кодом', async () => {
    const res = await call(body);
    expect(res.code).toBe(200);
    expect(res.body).toEqual({ options: ['gelest', 'gelesst', 'lesen'] });
  });

  it('ИИ занят — ошибка ИИ', async () => {
    gemini.error = new Error('busy');
    expect((await call(body)).body).toEqual({ error: 'ai_busy' });
  });
});
