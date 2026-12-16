/**
 * Своя аватарка (plan/new/avatar.md, Avatar 2): ссылка на загрузку, поставить, убрать.
 */
import { describe, expect, it } from '@jest/globals';
import {
  avatarUploadUrl,
  setAvatar,
  removeAvatar,
  isAvatarKey,
  AVATAR_DAILY_LIMIT,
  avatarGc,
  deleteAvatarFile,
} from '../_handlers/data/avatar.js';
import { isPhotoKey } from '../_r2.js';

const ME = '11111111-1111-4111-8111-111111111111';
const KEY = 'a/22222222-2222-4222-8222-222222222222.jpg';
const OLD = 'a/33333333-3333-4333-8333-333333333333.jpg';
const ENV = {
  R2_ACCOUNT_ID: 'acc',
  R2_ACCESS_KEY_ID: 'AKID',
  R2_SECRET_ACCESS_KEY: 'SECRET',
  R2_BUCKET: 'flashly-photos-staging',
  R2_PUBLIC_URL: 'https://pub-test.r2.dev/',
};

/** Поддельная база: загрузки сегодня, свои загрузки в журнале, текущая аватарка */
function fakeSql({ uploadsToday = 0, ownKeys = [KEY], current = null, userExists = true } = {}) {
  const calls = [];
  const sql = (strings, ...values) => {
    const text = strings.join('?');
    calls.push({ text, values });
    if (/COUNT\(\*\)/.test(text)) return Promise.resolve([{ n: uploadsToday }]);
    if (/SELECT 1 FROM photo_uploads/.test(text)) {
      return Promise.resolve(ownKeys.includes(values[1]) ? [{ '?column?': 1 }] : []);
    }
    if (/SELECT avatar_key FROM users/.test(text)) {
      return Promise.resolve(userExists ? [{ avatar_key: current }] : []);
    }
    return Promise.resolve([]);
  };
  return { sql, calls };
}

function fakeR2() {
  const deleted = [];
  return {
    deleted,
    deleteObject: async (_cfg, key) => {
      deleted.push(key);
    },
  };
}

describe('isAvatarKey', () => {
  it('только a/<uuid>.jpg — не фото карточки и не чужой адрес', () => {
    expect(isAvatarKey(KEY)).toBe(true);
    expect(isAvatarKey('p/22222222-2222-4222-8222-222222222222.jpg')).toBe(false);
    expect(isAvatarKey('https://evil.example/a.jpg')).toBe(false);
    expect(isAvatarKey('a/../p/x.jpg')).toBe(false);
    expect(isAvatarKey(null)).toBe(false);
    // и уборщик фото карточек аватарку своей не считает
    expect(isPhotoKey(KEY)).toBe(false);
  });
});

describe('avatarUploadUrl', () => {
  it('выдаёт ключ a/<uuid>.jpg, подписанную ссылку и пишет журнал', async () => {
    const { sql, calls } = fakeSql();
    const r = await avatarUploadUrl(sql, ME, { size: 30000 }, null, ENV);
    expect(isAvatarKey(r.key)).toBe(true);
    expect(r.publicUrl).toBe(`https://pub-test.r2.dev/${r.key}`);
    expect(new URL(r.uploadUrl).pathname).toBe(`/flashly-photos-staging/${r.key}`);
    expect(
      calls.some((c) => /INSERT INTO photo_uploads/.test(c.text) && c.values[1] === r.key)
    ).toBe(true);
    // лимит считается только по аватаркам
    expect(calls.some((c) => /COUNT\(\*\)/.test(c.text) && /LIKE 'a\/%'/.test(c.text))).toBe(true);
  });

  it('лимит в сутки → 429, журнал не пишется', async () => {
    const { sql, calls } = fakeSql({ uploadsToday: AVATAR_DAILY_LIMIT });
    await expect(avatarUploadUrl(sql, ME, { size: 10 }, null, ENV)).rejects.toMatchObject({
      status: 429,
    });
    expect(calls.some((c) => /INSERT/.test(c.text))).toBe(false);
  });

  it('не JPEG, большой файл, без R2', async () => {
    const { sql } = fakeSql();
    await expect(
      avatarUploadUrl(sql, ME, { size: 10, contentType: 'image/png' }, null, ENV)
    ).rejects.toMatchObject({ status: 415 });
    await expect(avatarUploadUrl(sql, ME, { size: 10_000_000 }, null, ENV)).rejects.toMatchObject({
      status: 413,
    });
    await expect(avatarUploadUrl(sql, ME, { size: 10 }, null, {})).rejects.toMatchObject({
      status: 503,
    });
  });
});

describe('setAvatar', () => {
  it('ставит свой ключ и удаляет старый файл', async () => {
    const { sql, calls } = fakeSql({ current: OLD });
    const r2 = fakeR2();
    const r = await setAvatar(sql, ME, { key: KEY }, null, ENV, r2);
    expect(r).toEqual({ avatarKey: KEY, avatarUrl: `https://pub-test.r2.dev/${KEY}` });
    expect(
      calls.some((c) => /UPDATE users SET avatar_key/.test(c.text) && c.values[0] === KEY)
    ).toBe(true);
    expect(r2.deleted).toEqual([OLD]);
  });

  it('тот же ключ ещё раз — файл не удаляется', async () => {
    const { sql } = fakeSql({ current: KEY });
    const r2 = fakeR2();
    await setAvatar(sql, ME, { key: KEY }, null, ENV, r2);
    expect(r2.deleted).toEqual([]);
  });

  it('ошибка удаления старого файла не мешает', async () => {
    const { sql } = fakeSql({ current: OLD });
    const r2 = {
      deleteObject: async () => {
        throw new Error('R2 down');
      },
    };
    await expect(setAvatar(sql, ME, { key: KEY }, null, ENV, r2)).resolves.toMatchObject({
      avatarKey: KEY,
    });
  });

  it('чужой или не наш ключ → 400/403, база не меняется', async () => {
    const { sql, calls } = fakeSql({ ownKeys: [] });
    await expect(setAvatar(sql, ME, { key: KEY }, null, ENV)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      setAvatar(sql, ME, { key: 'p/22222222-2222-4222-8222-222222222222.jpg' }, null, ENV)
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      setAvatar(sql, ME, { key: 'https://evil.example/a.jpg' }, null, ENV)
    ).rejects.toMatchObject({ status: 400 });
    expect(calls.some((c) => /UPDATE/.test(c.text))).toBe(false);
  });
});

describe('removeAvatar', () => {
  it('обнуляет ключ и удаляет файл', async () => {
    const { sql, calls } = fakeSql({ current: OLD });
    const r2 = fakeR2();
    const r = await removeAvatar(sql, ME, {}, null, ENV, r2);
    expect(r).toEqual({ avatarKey: null, avatarUrl: null });
    expect(calls.some((c) => /SET avatar_key = NULL/.test(c.text))).toBe(true);
    expect(r2.deleted).toEqual([OLD]);
  });

  it('аватарки нет — ничего не делает', async () => {
    const { sql, calls } = fakeSql({ current: null });
    const r2 = fakeR2();
    await removeAvatar(sql, ME, {}, null, ENV, r2);
    expect(calls.some((c) => /UPDATE/.test(c.text))).toBe(false);
    expect(r2.deleted).toEqual([]);
  });
});

describe('deleteAvatarFile', () => {
  it('удаляет только ключ a/…, ошибки не пробрасывает', async () => {
    const r2 = fakeR2();
    await deleteAvatarFile(OLD, ENV, r2);
    await deleteAvatarFile('p/22222222-2222-4222-8222-222222222222.jpg', ENV, r2);
    expect(r2.deleted).toEqual([OLD]);
    const broken = {
      deleteObject: async () => {
        throw new Error('R2 down');
      },
    };
    await expect(deleteAvatarFile(OLD, ENV, broken)).resolves.toBeUndefined();
  });
});

describe('avatarGc', () => {
  const NOW = Date.parse('2026-12-16T12:00:00Z');
  const DAY = 24 * 60 * 60 * 1000;
  const USED = KEY;
  const ORPHAN = OLD;
  const FRESH = 'a/44444444-4444-4444-8444-444444444444.jpg';

  function gcSetup() {
    const listed = [];
    const deleted = [];
    const r2 = {
      listObjects: async (_cfg, opts) => {
        listed.push(opts.prefix);
        return {
          items: [
            { key: USED, lastModified: NOW - 3 * DAY },
            { key: ORPHAN, lastModified: NOW - 3 * DAY },
            { key: FRESH, lastModified: NOW - DAY },
            { key: 'a/readme.txt', lastModified: NOW - 9 * DAY },
          ],
          nextToken: null,
        };
      },
      deleteObject: async (_cfg, key) => {
        deleted.push(key);
      },
    };
    const sql = (strings, ...values) => {
      const text = strings.join('?');
      if (/FROM users WHERE avatar_key = ANY/.test(text)) {
        return Promise.resolve(values[0].filter((k) => k === USED).map((k) => ({ avatar_key: k })));
      }
      return Promise.resolve([]);
    };
    return { sql, r2, listed, deleted };
  }

  it('сухой прогон: считает сирот по префиксу a/, ничего не удаляет', async () => {
    const { sql, r2, listed, deleted } = gcSetup();
    const r = await avatarGc(sql, { env: ENV, now: NOW, r2 });
    expect(listed).toEqual(['a/']);
    expect(r).toEqual({ dryRun: true, listed: 4, old: 2, orphans: 1, deleted: 0 });
    expect(deleted).toEqual([]);
  });

  it('PHOTO_GC_DELETE=1: удаляет только старый файл без ссылки', async () => {
    const { sql, r2, deleted } = gcSetup();
    const r = await avatarGc(sql, { env: { ...ENV, PHOTO_GC_DELETE: '1' }, now: NOW, r2 });
    expect(r.deleted).toBe(1);
    expect(deleted).toEqual([ORPHAN]);
  });
});
