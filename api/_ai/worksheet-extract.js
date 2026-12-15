import { MODELS, generateJson, parseJsonObject, sendAiError } from './gemini.js';
import { consumeRecognition } from './usage.js';
import { getAuthedUserId } from '../_auth.js';
import { log } from '../_log.js';
import { LANGS } from '../_worksheet/model.js';
import { MAX_PAGES, buildPrompt, readExtract } from '../_worksheet/extract.js';

/**
 * Тест из фото (plan/new/test_builder.md, Tests 20): фото листа с пропусками → упражнения теста.
 *
 * POST /api/ai?fn=worksheet-extract   Authorization: Bearer <токен>
 * Body: { lang: 'en' | 'de', files: [{ mimeType: image/* | application/pdf, base64 }] } — до 3 страниц,
 *   всего до ~4,2 МБ (лимит тела Vercel — 4,5 МБ; веб сжимает фото перед отправкой).
 * Ответ: { title, exercises, gaps: [{ gap, number, kind, sheet, ai, state, sure, reason, sentence }],
 *   errors, sheetAnswers, usage }
 *   exercises — упражнения варианта A с ответами ИИ; reason ≠ null — место попадает в «Проверь».
 *   Пропусков нет — exercises пустой, распознавание не списывается.
 * Лимит — общий с импортом карточек (usage.js, 20 в день) → 429 { error: 'daily_limit', limit, resetAt }.
 */

const MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
]);
const MIME_ALIASES = { 'image/jpg': 'image/jpeg', 'image/pjpeg': 'image/jpeg' };
const MAX_TOTAL_CHARS = 4_200_000;

/** Проверка тела запроса → { lang, files } | { error } */
export function readBody(body) {
  const b = body && typeof body === 'object' ? body : {};
  if (!LANGS.includes(b.lang)) return { error: 'lang' };
  if (!Array.isArray(b.files) || b.files.length === 0) return { error: 'files' };
  if (b.files.length > MAX_PAGES) return { error: 'too_many_files' };
  let total = 0;
  const files = [];
  for (const f of b.files) {
    const raw = typeof f?.mimeType === 'string' ? f.mimeType.trim().toLowerCase() : '';
    const mimeType = MIME_ALIASES[raw] || raw;
    if (!MIME_TYPES.has(mimeType)) return { error: 'file_type' };
    if (typeof f.base64 !== 'string' || !f.base64) return { error: 'files' };
    total += f.base64.length;
    files.push({ mimeType, data: f.base64 });
  }
  if (total > MAX_TOTAL_CHARS) return { error: 'too_large' };
  return { lang: b.lang, files };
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
    quota = await consumeRecognition(userId);
  } catch (error) {
    log.error('worksheet-extract', 'usage check failed', error?.message || error);
    return res.status(500).json({ error: 'Failed to check usage' });
  }
  if (!quota.ok) return res.status(429).json({ error: 'daily_limit', ...quota.usage });

  try {
    const text = await generateJson({
      models: MODELS.vision,
      prompt: buildPrompt(input.lang),
      files: input.files,
      temperature: 0.1,
      maxOutputTokens: 16384,
    });
    const out = readExtract(parseJsonObject(text), input.lang);
    if (out.gaps.length === 0) await quota.refund();
    return res.status(200).json({ ...out, usage: quota.usage });
  } catch (error) {
    await quota.refund();
    return sendAiError(res, error, 'Failed to read the worksheet');
  }
}
