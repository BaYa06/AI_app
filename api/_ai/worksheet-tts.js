/**
 * Озвучка текста аудио в тесте (plan/new/test_builder.md, Tests 60, LT2).
 *
 * POST /api/ai?fn=worksheet-tts { worksheetId, lang, text, voices?: { "<говорящий>": "<голос>" } }
 *   → { key, durationSec, voices, chars, usage: { used, limit, resetAt } }
 *
 * Один запрос SSML к Azure: строки «Имя: реплика» — каждому говорящему свой голос, строки без имени —
 * голосом рассказчика (первый голос языка). Склейка MP3 не нужна. Сервер кладёт готовый MP3 в R2
 * один раз (ключ s/<uuid>.mp3, как у загруженного файла), ученики слушают этот файл.
 * Только автор теста. Свой месячный лимит знаков на учителя (в api_rate_limits), чтобы один
 * учитель не съел общий лимит Azure F0 (~0,5 млн знаков в месяц вместе с озвучкой слов).
 * Ошибки: 429 tts_limit — наш лимит; 429 azure_limit — лимит Azure («Лимит озвучки исчерпан,
 * загрузите файл»); 413 text_too_long; 400 too_many_voices.
 */
import { createSql } from '../_sql.js';
import { getAuthedUserId } from '../_auth.js';
import { log } from '../_log.js';
import { HttpError, uuid } from '../_access.js';
import { r2Config, putObject } from '../_r2.js';
import { LIMITS, splitSpeaker } from '../_worksheet/model.js';
import { escapeXml } from './tts.js';
import { ensureTable } from './usage.js';
import { reserveAudioKey } from '../_handlers/worksheet/audio.js';

export const MONTHLY_CHARS = Number(process.env.WORKSHEET_TTS_MONTHLY_CHARS) || 20000;
const ACTION = 'worksheet-tts-chars';
const TIMEOUT_MS = 60_000;
/** Azure: не больше 50 элементов <voice> в одном SSML */
export const MAX_VOICE_BLOCKS = 50;
/** audio-24khz-48kbitrate-mono-mp3: 48 кбит/с = 6 000 байт в секунду */
const MP3_BYTES_PER_SEC = 6000;

/**
 * Голоса Azure Neural по языку: первый — рассказчик; дальше чередуем женский и мужской, чтобы
 * в диалоге говорящих было легко различить.
 */
export const WORKSHEET_VOICES = {
  en: ['en-US-AvaNeural', 'en-US-AndrewNeural', 'en-US-EmmaNeural', 'en-US-BrianNeural'],
  de: ['de-DE-KatjaNeural', 'de-DE-ConradNeural', 'de-DE-AmalaNeural', 'de-DE-KillianNeural'],
  ru: ['ru-RU-SvetlanaNeural', 'ru-RU-DmitryNeural', 'ru-RU-DariyaNeural'],
  es: ['es-ES-ElviraNeural', 'es-ES-AlvaroNeural'],
  fr: ['fr-FR-DeniseNeural', 'fr-FR-HenriNeural'],
  it: ['it-IT-ElsaNeural', 'it-IT-DiegoNeural'],
  zh: ['zh-CN-XiaoxiaoNeural', 'zh-CN-YunxiNeural'],
  ja: ['ja-JP-NanamiNeural', 'ja-JP-KeitaNeural'],
  ko: ['ko-KR-SunHiNeural', 'ko-KR-InJoonNeural'],
  tr: ['tr-TR-EmelNeural', 'tr-TR-AhmetNeural'],
};

export function voicesFor(lang) {
  const base = String(lang || '')
    .toLowerCase()
    .split('-')[0];
  return WORKSHEET_VOICES[base] || null;
}

/**
 * Текст → блоки { voice, text } для SSML. Говорящие получают голоса по порядку появления
 * (рассказчик — первый голос, говорящие — со второго по кругу), учитель может задать свой голос
 * любому говорящему (voices). Соседние строки одним голосом склеиваются в один блок.
 */
export function scriptBlocks(text, lang, chosen = {}) {
  const list = voicesFor(lang);
  if (!list) throw new HttpError(400, 'unsupported_lang');
  const assigned = {};
  let next = 1;
  const voiceOf = (name) => {
    if (!(name in assigned)) {
      const own = chosen?.[name];
      if (own && list.includes(own)) assigned[name] = own;
      else {
        assigned[name] = list[next % list.length];
        next += 1;
      }
    }
    return assigned[name];
  };
  const blocks = [];
  for (const raw of String(text).split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const sp = splitSpeaker(line);
    const voice = sp ? voiceOf(sp.name) : list[0];
    const said = (sp ? sp.rest : line).trim();
    if (!said) continue;
    const last = blocks[blocks.length - 1];
    if (last && last.voice === voice) last.text += `\n${said}`;
    else blocks.push({ voice, text: said });
  }
  if (!blocks.length) throw new HttpError(400, 'empty_text');
  if (blocks.length > MAX_VOICE_BLOCKS) throw new HttpError(400, 'too_many_voices');
  return { blocks, voices: assigned };
}

/** SSML: реплики разделены короткой паузой, переносы строк внутри блока — паузой поменьше */
export function scriptSsml(blocks, lang) {
  const locale = blocks[0].voice.split('-').slice(0, 2).join('-');
  const body = blocks
    .map(
      (b) =>
        `<voice name='${b.voice}'>` +
        b.text
          .split('\n')
          .map((t) => escapeXml(t))
          .join("<break time='400ms'/>") +
        `<break time='600ms'/></voice>`
    )
    .join('');
  return `<speak version='1.0' xml:lang='${locale}'>${body}</speak>`;
}

function monthWindow(now = new Date()) {
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const reset = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  return { windowStart: new Date(start).toISOString(), resetAt: new Date(reset).toISOString() };
}

/** Списывает знаки атомарно: при превышении строка не меняется → null */
export async function consumeChars(sql, me, chars, now = new Date()) {
  const { windowStart, resetAt } = monthWindow(now);
  await ensureTable(sql);
  const rows = await sql`
    INSERT INTO api_rate_limits (user_id, action, window_start, attempts)
    VALUES (${me}::uuid, ${ACTION}, ${windowStart}::timestamptz, ${chars})
    ON CONFLICT (user_id, action, window_start) DO UPDATE SET
      attempts = api_rate_limits.attempts + ${chars}
      WHERE api_rate_limits.attempts + ${chars} <= ${MONTHLY_CHARS}
    RETURNING attempts
  `;
  if (!rows.length || rows[0].attempts > MONTHLY_CHARS) return null;
  const used = rows[0].attempts;
  return {
    usage: { used, limit: MONTHLY_CHARS, resetAt },
    refund: () =>
      sql`
        UPDATE api_rate_limits SET attempts = GREATEST(attempts - ${chars}, 0)
        WHERE user_id = ${me}::uuid AND action = ${ACTION} AND window_start = ${windowStart}::timestamptz
      `.catch((e) => log.error('worksheet-tts', 'refund failed', e?.message || e)),
  };
}

/** Основная работа без req/res — для тестов. fetchImpl — запрос к Azure. */
export async function synthesizeWorksheetAudio(
  sql,
  me,
  body,
  { env = process.env, fetchImpl = fetch, put = putObject } = {}
) {
  const key0 = env.AZURE_SPEECH_KEY;
  const region = env.AZURE_SPEECH_REGION;
  if (!key0 || !region) throw new HttpError(503, 'tts_not_configured');
  const cfg = r2Config(env);
  if (!cfg) throw new HttpError(503, 'audio_unavailable');

  const worksheetId = uuid(body?.worksheetId, 'worksheetId');
  const text = String(body?.text || '').trim();
  if (!text) throw new HttpError(400, 'empty_text');
  if (text.length > LIMITS.audioScript) throw new HttpError(413, 'text_too_long');
  const { blocks, voices } = scriptBlocks(text, body?.lang, body?.voices);
  const chars = blocks.reduce((n, b) => n + b.text.length, 0);

  const own = await sql`
    SELECT 1 FROM worksheets
    WHERE id = ${worksheetId}::uuid AND created_by = ${me}::uuid AND deleted_at IS NULL
  `;
  if (!own.length) throw new HttpError(404, 'not_found');

  const spent = await consumeChars(sql, me, chars);
  if (!spent) throw new HttpError(429, 'tts_limit');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let audio;
  try {
    const azure = await fetchImpl(
      `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`,
      {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': key0,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
          'User-Agent': 'flashly-worksheet-tts',
        },
        body: scriptSsml(blocks, body?.lang),
        signal: controller.signal,
      }
    );
    if (!azure.ok) {
      const detail = await azure.text().catch(() => '');
      log.warn('worksheet-tts', `azure ${azure.status}`, detail.slice(0, 200));
      await spent.refund();
      throw new HttpError(
        azure.status === 429 ? 429 : 502,
        azure.status === 429 ? 'azure_limit' : 'tts_failed'
      );
    }
    audio = Buffer.from(await azure.arrayBuffer());
  } catch (e) {
    if (e instanceof HttpError) throw e;
    await spent.refund();
    log.warn('worksheet-tts', 'request failed', e?.message || e);
    throw new HttpError(504, 'tts_timeout');
  } finally {
    clearTimeout(timer);
  }

  const durationSec = Math.max(1, Math.round(audio.length / MP3_BYTES_PER_SEC));
  if (durationSec > LIMITS.audioSec) {
    await spent.refund();
    throw new HttpError(413, 'audio_too_long');
  }
  const key = await reserveAudioKey(sql, me, 'mp3');
  await put(cfg, key, audio, 'audio/mpeg');
  log.info('worksheet-tts', `ok chars=${chars} blocks=${blocks.length} bytes=${audio.length}`);
  return {
    key,
    durationSec,
    voices,
    chars,
    publicUrl: cfg.publicUrl ? `${cfg.publicUrl}/${key}` : null,
    usage: spent.usage,
  };
}

export default async function worksheetTts(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const me = await getAuthedUserId(req);
  if (!me) return res.status(401).json({ error: 'unauthorized' });
  try {
    return res.status(200).json(await synthesizeWorksheetAudio(createSql(), me, req.body || {}));
  } catch (e) {
    if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
    log.error('worksheet-tts', 'failed', e);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
