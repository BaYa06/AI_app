/**
 * Озвучка текста аудио в тесте (plan/new/test_builder.md, Tests 60).
 */
import { describe, expect, it, jest } from '@jest/globals';

jest.mock('../_log.js', () => ({
  log: { error: () => {}, warn: () => {}, info: () => {}, debug: () => {} },
}));

const {
  MONTHLY_CHARS,
  MAX_VOICE_BLOCKS,
  scriptBlocks,
  scriptSsml,
  synthesizeWorksheetAudio,
} = require('../_ai/worksheet-tts.js');
const { isAudioKey } = require('../_photoKey.js');

const ME = '11111111-1111-4111-8111-111111111111';
const WS = '22222222-2222-4222-8222-222222222222';
const ENV = {
  AZURE_SPEECH_KEY: 'k',
  AZURE_SPEECH_REGION: 'swedencentral',
  R2_ACCOUNT_ID: 'acc',
  R2_ACCESS_KEY_ID: 'AKID',
  R2_SECRET_ACCESS_KEY: 'SECRET',
  R2_BUCKET: 'b',
  R2_PUBLIC_URL: 'https://img.example',
};

const DIALOG = `Kellner: Guten Tag! Was möchten Sie?
Gast: Einen Kaffee, bitte.
Kellner: Mit Milch?
Gast: Ja, gern.`;

describe('scriptBlocks', () => {
  it('говорящим — голоса по очереди со второго, рассказчику — первый', () => {
    const { blocks, voices } = scriptBlocks(`Im Café.\n${DIALOG}`, 'de');
    expect(voices).toEqual({ Kellner: 'de-DE-ConradNeural', Gast: 'de-DE-AmalaNeural' });
    expect(blocks.map((b) => b.voice)).toEqual([
      'de-DE-KatjaNeural',
      'de-DE-ConradNeural',
      'de-DE-AmalaNeural',
      'de-DE-ConradNeural',
      'de-DE-AmalaNeural',
    ]);
    expect(blocks[1].text).toBe('Guten Tag! Was möchten Sie?');
  });

  it('голос учителя для говорящего; чужой голос не принимаем; один голос подряд — один блок', () => {
    const { voices } = scriptBlocks(DIALOG, 'de', {
      Gast: 'de-DE-KillianNeural',
      Kellner: 'en-US-AvaNeural',
    });
    expect(voices.Gast).toBe('de-DE-KillianNeural');
    expect(voices.Kellner).toBe('de-DE-ConradNeural');
    const plain = scriptBlocks('Erste Zeile.\n\nZweite Zeile.', 'de-DE');
    expect(plain.blocks).toEqual([
      { voice: 'de-DE-KatjaNeural', text: 'Erste Zeile.\nZweite Zeile.' },
    ]);
  });

  it('ошибки: язык, пусто, больше 50 смен голоса', () => {
    expect(() => scriptBlocks('Hallo', 'xx')).toThrow('unsupported_lang');
    expect(() => scriptBlocks('\n  \n', 'de')).toThrow('empty_text');
    const many = Array.from({ length: MAX_VOICE_BLOCKS + 1 }, (_, i) =>
      i % 2 ? 'Anna: ja' : 'Ben: nein'
    ).join('\n');
    expect(() => scriptBlocks(many, 'de')).toThrow('too_many_voices');
  });

  it('SSML: голос на блок, экранирование, паузы', () => {
    const { blocks } = scriptBlocks('Tom: A & B <c>\nAnna: "ok"', 'en');
    const ssml = scriptSsml(blocks, 'en');
    expect(ssml.startsWith("<speak version='1.0' xml:lang='en-US'>")).toBe(true);
    expect(ssml).toContain("<voice name='en-US-AndrewNeural'>A &amp; B &lt;c&gt;");
    expect(ssml).toContain('&quot;ok&quot;');
    expect(ssml.match(/<voice /g)).toHaveLength(2);
  });
});

function fakeSql({ own = true, used = 0, today = 0 } = {}) {
  const calls = [];
  let spent = used;
  const sql = (strings, ...values) => {
    const text = strings.join('?');
    calls.push({ text, values });
    if (/CREATE TABLE/.test(text)) return Promise.resolve([]);
    if (/FROM worksheets/.test(text)) return Promise.resolve(own ? [{ 1: 1 }] : []);
    if (/INSERT INTO api_rate_limits/.test(text)) {
      const chars = values[3];
      if (spent + chars > MONTHLY_CHARS) return Promise.resolve([]);
      spent += chars;
      return Promise.resolve([{ attempts: spent }]);
    }
    if (/UPDATE api_rate_limits/.test(text)) {
      spent -= values[0];
      return Promise.resolve([]);
    }
    if (/COUNT\(\*\)/.test(text)) return Promise.resolve([{ n: today }]);
    return Promise.resolve([]);
  };
  sql.spent = () => spent;
  return { sql, calls };
}
const azureOk = (bytes = 6000 * 42) =>
  jest.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(bytes) }));

describe('synthesizeWorksheetAudio', () => {
  const body = { worksheetId: WS, lang: 'de', text: DIALOG };

  it('один запрос к Azure, MP3 в R2 по ключу s/<uuid>.mp3, длительность по размеру', async () => {
    const { sql } = fakeSql();
    const fetchImpl = azureOk();
    const put = jest.fn(async () => {});
    const r = await synthesizeWorksheetAudio(sql, ME, body, { env: ENV, fetchImpl, put });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][1].body).toContain("<voice name='de-DE-ConradNeural'>");
    expect(isAudioKey(r.key)).toBe(true);
    expect(r.key.endsWith('.mp3')).toBe(true);
    expect(r.durationSec).toBe(42);
    expect(put).toHaveBeenCalledWith(expect.anything(), r.key, expect.any(Buffer), 'audio/mpeg');
    expect(r.publicUrl).toBe(`https://img.example/${r.key}`);
    // Имена говорящих не озвучиваются и не считаются
    expect(r.chars).toBe(DIALOG.replace(/(Kellner|Gast): /g, '').replace(/\n/g, '').length);
    expect(r.usage).toMatchObject({ used: r.chars, limit: MONTHLY_CHARS });
  });

  it('лимит месяца → 429 tts_limit, Azure не зовём', async () => {
    const { sql } = fakeSql({ used: MONTHLY_CHARS - 5 });
    const fetchImpl = azureOk();
    await expect(
      synthesizeWorksheetAudio(sql, ME, body, { env: ENV, fetchImpl, put: async () => {} })
    ).rejects.toMatchObject({ status: 429, message: 'tts_limit' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('Azure 429 → azure_limit и знаки возвращаются', async () => {
    const { sql } = fakeSql();
    const fetchImpl = jest.fn(async () => ({ ok: false, status: 429, text: async () => '' }));
    await expect(
      synthesizeWorksheetAudio(sql, ME, body, { env: ENV, fetchImpl, put: async () => {} })
    ).rejects.toMatchObject({ status: 429, message: 'azure_limit' });
    expect(sql.spent()).toBe(0);
  });

  it('чужой тест → 404; длинный текст → 413; без Azure → 503', async () => {
    const opts = { env: ENV, fetchImpl: azureOk(), put: async () => {} };
    await expect(
      synthesizeWorksheetAudio(fakeSql({ own: false }).sql, ME, body, opts)
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      synthesizeWorksheetAudio(fakeSql().sql, ME, { ...body, text: 'a'.repeat(3001) }, opts)
    ).rejects.toMatchObject({ status: 413, message: 'text_too_long' });
    await expect(
      synthesizeWorksheetAudio(fakeSql().sql, ME, body, { ...opts, env: { R2_BUCKET: 'b' } })
    ).rejects.toMatchObject({ status: 503 });
  });

  it('аудио длиннее 10 минут → 413, знаки возвращаются, файл не пишется', async () => {
    const { sql } = fakeSql();
    const put = jest.fn();
    await expect(
      synthesizeWorksheetAudio(sql, ME, body, { env: ENV, fetchImpl: azureOk(6000 * 601), put })
    ).rejects.toMatchObject({ status: 413, message: 'audio_too_long' });
    expect(put).not.toHaveBeenCalled();
    expect(sql.spent()).toBe(0);
  });
});
