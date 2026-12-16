import { createSql } from '../_sql.js';
import { getAuthedUserId } from '../_auth.js';
import { log } from '../_log.js';
import { MODELS, generateJson, parseJsonArray, sendAiError } from './gemini.js';
import { LANGS, LIMITS } from '../_worksheet/model.js';
import {
  WANT_BANK,
  WANT_ORDER,
  buildBankPrompt,
  buildPrompt,
  pickBankWords,
  pickDistractors,
} from '../_worksheet/distractors.js';

/**
 * «Подобрать неверные (ИИ)» для пропуска с выбором (plan/new/test_builder.md, Tests 22).
 *
 * POST /api/ai?fn=worksheet-distractors   Authorization: Bearer <токен>
 * Body: { lang: 'en' | 'de', sentence: 'Ich habe das Buch ___.', answer: 'gelesen', hint?, existing?: [] }
 *   sentence — предложение, пропуск — «___»; existing — варианты, которые уже стоят (их не повторяем).
 * Ответ: { options: ['gelest', 'gelesst', 'lesen'] } — до 3, проверены кодом; учитель правит в полях.
 * Банк слов / «Собери» (Tests 32): { lang, target: 'bank' | 'order', sentences: ['Du [hast] …'],
 *   answers: ['hast', …], existing?: [] } → { options } — до 4 лишних слов для банка, до 2 плиток
 *   для сборки (sentences — одно предложение, answers — его слова).
 * Лимит — запросов в час (api_rate_limits, 'ai-ws-distractors'): кнопка дешёвая и жмётся у каждого
 * пропуска, поэтому не тратит дневные распознавания фото.
 */

export const HOURLY_LIMIT = Number(process.env.AI_WS_DISTRACTORS_HOURLY_LIMIT) || 60;
const ACTION = 'ai-ws-distractors';
const MAX_SENTENCE = 600;

const text = (v, max) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null);

const MAX_SENTENCES = 30;

/** Банк / сборка: { lang, target, sentences, answers, existing, want } | { error } */
function readBankBody(b) {
  const sentences = Array.isArray(b.sentences)
    ? b.sentences.slice(0, MAX_SENTENCES).map((t) => text(t, MAX_SENTENCE))
    : [];
  if (!sentences.length || sentences.some((t) => !t)) return { error: 'sentence' };
  const answers = Array.isArray(b.answers)
    ? b.answers.filter((a) => typeof a === 'string' && a.trim()).slice(0, 200)
    : [];
  if (!answers.length) return { error: 'answer' };
  const existing = Array.isArray(b.existing)
    ? b.existing.filter((o) => typeof o === 'string').slice(0, LIMITS.bankDistractors)
    : [];
  const want = b.target === 'order' ? WANT_ORDER : WANT_BANK;
  return { lang: b.lang, target: b.target, sentences, answers, existing, want };
}

/** Проверка тела → { lang, sentence, answer, hint, existing } | банк/сборка | { error } */
export function readBody(body) {
  const b = body && typeof body === 'object' ? body : {};
  if (!LANGS.includes(b.lang)) return { error: 'lang' };
  if (b.target === 'bank' || b.target === 'order') return readBankBody(b);
  const sentence = text(b.sentence, MAX_SENTENCE);
  if (!sentence || !sentence.includes('___')) return { error: 'sentence' };
  const answer = text(b.answer, LIMITS.answer);
  if (!answer) return { error: 'answer' };
  const hint = b.hint == null || b.hint === '' ? null : text(b.hint, LIMITS.hint);
  if (b.hint && !hint) return { error: 'hint' };
  const existing = Array.isArray(b.existing)
    ? b.existing.filter((o) => typeof o === 'string').slice(0, 5)
    : [];
  return { lang: b.lang, sentence, answer, hint, existing };
}

async function consume(sql, userId) {
  const now = new Date();
  const start = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    now.getUTCHours()
  );
  const windowStart = new Date(start).toISOString();
  await sql`
    CREATE TABLE IF NOT EXISTS api_rate_limits (
      user_id UUID NOT NULL,
      action VARCHAR(50) NOT NULL,
      window_start TIMESTAMPTZ NOT NULL,
      attempts INT NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, action, window_start)
    )
  `;
  const rows = await sql`
    INSERT INTO api_rate_limits (user_id, action, window_start, attempts)
    VALUES (${userId}::uuid, ${ACTION}, ${windowStart}::timestamptz, 1)
    ON CONFLICT (user_id, action, window_start) DO UPDATE SET attempts = api_rate_limits.attempts + 1
    WHERE api_rate_limits.attempts < ${HOURLY_LIMIT}
    RETURNING attempts
  `;
  return rows.length > 0
    ? { ok: true }
    : { ok: false, resetAt: new Date(start + 3600_000).toISOString() };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const userId = await getAuthedUserId(req);
  if (!userId) return res.status(401).json({ error: 'unauthorized' });

  const input = readBody(req.body);
  if (input.error) return res.status(400).json({ error: input.error });

  let quota;
  try {
    quota = await consume(createSql(), userId);
  } catch (error) {
    log.error('worksheet-distractors', 'usage check failed', error?.message || error);
    return res.status(500).json({ error: 'Failed to check usage' });
  }
  if (!quota.ok) return res.status(429).json({ error: 'hourly_limit', resetAt: quota.resetAt });

  try {
    const raw = await generateJson({
      models: MODELS.text,
      prompt: input.target ? buildBankPrompt(input) : buildPrompt(input),
      temperature: 0.5,
      maxOutputTokens: 512,
    });
    const list = parseJsonArray(raw);
    const options = input.target ? pickBankWords(list, input) : pickDistractors(list, input);
    return res.status(200).json({ options });
  } catch (error) {
    return sendAiError(res, error, 'Failed to suggest options');
  }
}
