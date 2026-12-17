/**
 * Аудио тестов: ссылка на загрузку, лимиты, уборщик папки s/ (plan/new/test_builder.md, Tests 59).
 */
import { describe, expect, it } from '@jest/globals';
import {
  AUDIO_DAILY_LIMIT,
  AUDIO_MAX_BYTES,
  audioGc,
  validateAudioRequest,
  worksheetAudioUploadUrl,
} from '../_handlers/worksheet/audio.js';
import { isAudioKey } from '../_photoKey.js';

const ME = '11111111-1111-4111-8111-111111111111';
const WS = '22222222-2222-4222-8222-222222222222';
const ENV = {
  R2_ACCOUNT_ID: 'acc',
  R2_ACCESS_KEY_ID: 'AKID',
  R2_SECRET_ACCESS_KEY: 'SECRET',
  R2_BUCKET: 'flashly-photos-staging',
  R2_PUBLIC_URL: 'https://img.example/',
};

function fakeSql({ today = 0, own = true, used = [] } = {}) {
  const calls = [];
  const sql = (strings, ...values) => {
    const text = strings.join('?');
    calls.push({ text, values });
    if (/COUNT\(\*\)/.test(text)) return Promise.resolve([{ n: today }]);
    if (/FROM worksheets\s+WHERE id/.test(text)) return Promise.resolve(own ? [{ 1: 1 }] : []);
    if (/jsonb_path_query/.test(text)) {
      return Promise.resolve(used.filter((k) => values.at(-1).includes(k)).map((k) => ({ k })));
    }
    return Promise.resolve([]);
  };
  return { sql, calls };
}

describe('validateAudioRequest', () => {
  it('MP3 → mp3, M4A (audio/mp4) → m4a', () => {
    expect(validateAudioRequest({ size: 10, contentType: 'audio/mpeg' }).ext).toBe('mp3');
    expect(validateAudioRequest({ size: 10, contentType: 'audio/mp4' }).ext).toBe('m4a');
  });
  it('без размера, больше 10 МБ, чужой тип — ошибки', () => {
    expect(() => validateAudioRequest({ contentType: 'audio/mpeg' })).toThrow('size required');
    expect(() =>
      validateAudioRequest({ size: AUDIO_MAX_BYTES + 1, contentType: 'audio/mpeg' })
    ).toThrow('audio_too_large');
    expect(() => validateAudioRequest({ size: 10, contentType: 'audio/wav' })).toThrow(
      'audio_type'
    );
  });
});

describe('worksheetAudioUploadUrl', () => {
  const body = { worksheetId: WS, size: 500000, contentType: 'audio/mpeg' };

  it('ключ s/<uuid>.mp3, подписанная ссылка на 10 минут, запись в журнал', async () => {
    const { sql, calls } = fakeSql();
    const r = await worksheetAudioUploadUrl(sql, ME, body, ENV);
    expect(isAudioKey(r.key)).toBe(true);
    expect(r.key.endsWith('.mp3')).toBe(true);
    expect(r.publicUrl).toBe(`https://img.example/${r.key}`);
    const u = new URL(r.uploadUrl);
    expect(u.pathname).toBe(`/flashly-photos-staging/${r.key}`);
    expect(u.searchParams.get('X-Amz-Expires')).toBe('600');
    expect(calls.some((c) => /INSERT INTO photo_uploads/.test(c.text))).toBe(true);
    // Лимит считается только по аудио (папка s/), не по фото карточек
    expect(calls.find((c) => /COUNT/.test(c.text)).text).toContain("key LIKE 's/%'");
  });

  it('лимит в сутки → 429 без записи; чужой тест → 404; без R2 → 503', async () => {
    let f = fakeSql({ today: AUDIO_DAILY_LIMIT });
    await expect(worksheetAudioUploadUrl(f.sql, ME, body, ENV)).rejects.toMatchObject({
      status: 429,
      message: 'audio_limit',
    });
    expect(f.calls.some((c) => /INSERT/.test(c.text))).toBe(false);
    f = fakeSql({ own: false });
    await expect(worksheetAudioUploadUrl(f.sql, ME, body, ENV)).rejects.toMatchObject({
      status: 404,
    });
    await expect(worksheetAudioUploadUrl(f.sql, ME, body, {})).rejects.toMatchObject({
      status: 503,
    });
    await expect(
      worksheetAudioUploadUrl(f.sql, ME, { ...body, worksheetId: 'x' }, ENV)
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe('audioGc', () => {
  const NOW = Date.parse('2026-12-17T03:00:00Z');
  const OLD = NOW - 72 * 3600e3;
  const k = (n, ext = 'mp3') => `s/0b6f2a52-1c3d-4e5f-8a9b-0c1d2e3f4a5${n}.${ext}`;
  const r2 = (items) => {
    const deleted = [];
    const prefixes = [];
    return {
      deleted,
      prefixes,
      listObjects: async (_cfg, { prefix }) => {
        prefixes.push(prefix);
        return { items, nextToken: null };
      },
      deleteObject: async (_cfg, key) => deleted.push(key),
    };
  };

  it('смотрит только s/, удаляет старые файлы без ссылок из тестов и снимков', async () => {
    const ops = r2([
      { key: k(1), lastModified: OLD }, // есть в тесте
      { key: k(2, 'm4a'), lastModified: OLD }, // сирота
      { key: k(3), lastModified: NOW - 3600e3 }, // свежий — не трогаем
      { key: 's/readme.txt', lastModified: OLD }, // чужой файл
    ]);
    const { sql, calls } = fakeSql({ used: [k(1)] });
    const r = await audioGc(sql, { env: { ...ENV, PHOTO_GC_DELETE: '1' }, now: NOW, r2: ops });
    expect(ops.prefixes).toEqual(['s/']);
    expect(ops.deleted).toEqual([k(2, 'm4a')]);
    expect(r).toMatchObject({ dryRun: false, listed: 4, old: 2, orphans: 1, deleted: 1 });
    const q = calls.find((c) => /jsonb_path_query/.test(c.text)).text;
    expect(q).toContain('FROM worksheets');
    expect(q).toContain('worksheet_snapshot');
  });

  it('без PHOTO_GC_DELETE=1 — только считает', async () => {
    const ops = r2([{ key: k(2), lastModified: OLD }]);
    const { sql } = fakeSql();
    const r = await audioGc(sql, { env: ENV, now: NOW, r2: ops });
    expect(r).toMatchObject({ dryRun: true, orphans: 1, deleted: 0 });
    expect(ops.deleted).toEqual([]);
  });
});
