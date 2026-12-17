/**
 * Фото карточек (plan/new/card_photos.md): ссылка на загрузку, ключи, разбор списка R2.
 */
import { describe, expect, it } from '@jest/globals';
import {
  photoUploadUrl,
  validatePhotoRequest,
  PHOTO_DAILY_LIMIT,
  PHOTO_MAX_BYTES,
  photoGc,
  reportTestImage,
} from '../_handlers/data/photos.js';
import { isPhotoKey, parseListXml, presignPut, r2Config } from '../_r2.js';

const ME = '11111111-1111-4111-8111-111111111111';
const ENV = {
  R2_ACCOUNT_ID: 'acc',
  R2_ACCESS_KEY_ID: 'AKID',
  R2_SECRET_ACCESS_KEY: 'SECRET',
  R2_BUCKET: 'flashly-photos-staging',
  R2_PUBLIC_URL: 'https://pub-test.r2.dev/',
};

function fakeSql(uploadsToday = 0) {
  const calls = [];
  const sql = (strings, ...values) => {
    const text = strings.join('?');
    calls.push({ text, values });
    if (/COUNT\(\*\)/.test(text)) return Promise.resolve([{ n: uploadsToday }]);
    return Promise.resolve([]);
  };
  return { sql, calls };
}

describe('validatePhotoRequest', () => {
  it('принимает JPEG до лимита', () => {
    expect(validatePhotoRequest({ size: 70000 })).toEqual({
      size: 70000,
      contentType: 'image/jpeg',
    });
  });
  it('отклоняет без размера, слишком большой и не JPEG', () => {
    expect(() => validatePhotoRequest({})).toThrow('size required');
    expect(() => validatePhotoRequest({ size: 1.5 })).toThrow('size required');
    expect(() => validatePhotoRequest({ size: PHOTO_MAX_BYTES + 1 })).toThrow('photo_too_large');
    expect(() => validatePhotoRequest({ size: 10, contentType: 'image/png' })).toThrow('jpeg_only');
  });
});

describe('photoUploadUrl', () => {
  it('выдаёт ключ p/<uuid>.jpg, подписанную ссылку и публичный адрес', async () => {
    const { sql, calls } = fakeSql(0);
    const r = await photoUploadUrl(sql, ME, { size: 1234 }, null, ENV);
    expect(isPhotoKey(r.key)).toBe(true);
    expect(r.publicUrl).toBe(`https://pub-test.r2.dev/${r.key}`);
    const u = new URL(r.uploadUrl);
    expect(u.host).toBe('acc.r2.cloudflarestorage.com');
    expect(u.pathname).toBe(`/flashly-photos-staging/${r.key}`);
    expect(u.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(u.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
    // Ключ записан в журнал загрузок
    expect(
      calls.some((c) => /INSERT INTO photo_uploads/.test(c.text) && c.values[1] === r.key)
    ).toBe(true);
  });

  it('лимит в сутки → 429, журнал не пишется', async () => {
    const { sql, calls } = fakeSql(PHOTO_DAILY_LIMIT);
    await expect(photoUploadUrl(sql, ME, { size: 10 }, null, ENV)).rejects.toMatchObject({
      status: 429,
    });
    expect(calls.some((c) => /INSERT/.test(c.text))).toBe(false);
  });

  it('без настроек R2 → 503', async () => {
    const { sql } = fakeSql(0);
    await expect(photoUploadUrl(sql, ME, { size: 10 }, null, {})).rejects.toMatchObject({
      status: 503,
    });
  });
});

describe('ключи и R2', () => {
  it('isPhotoKey пропускает только p/<uuid>.jpg', () => {
    expect(isPhotoKey('p/0f0e8a3c-1b2d-4e5f-8a9b-0c1d2e3f4a5b.jpg')).toBe(true);
    expect(isPhotoKey('https://evil.example/x.jpg')).toBe(false);
    expect(isPhotoKey('p/../x.jpg')).toBe(false);
    expect(isPhotoKey('p/0F0E8A3C-1B2D-4E5F-8A9B-0C1D2E3F4A5B.jpg')).toBe(false);
    expect(isPhotoKey(null)).toBe(false);
  });

  it('presignPut подписывает размер и тип', async () => {
    const url = await presignPut(r2Config(ENV), 'p/x.jpg', {
      contentType: 'image/jpeg',
      contentLength: 99,
    });
    expect(new URL(url).searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('parseListXml достаёт ключи, даты и токен продолжения', () => {
    const xml = `<ListBucketResult><IsTruncated>true</IsTruncated>
      <Contents><Key>p/a.jpg</Key><LastModified>2026-12-01T10:00:00.000Z</LastModified></Contents>
      <Contents><Key>p/b.jpg</Key><LastModified>2026-12-02T10:00:00.000Z</LastModified></Contents>
      <NextContinuationToken>tok</NextContinuationToken></ListBucketResult>`;
    const r = parseListXml(xml);
    expect(r.items.map((i) => i.key)).toEqual(['p/a.jpg', 'p/b.jpg']);
    expect(r.items[0].lastModified).toBe(Date.parse('2026-12-01T10:00:00.000Z'));
    expect(r.nextToken).toBe('tok');
    expect(parseListXml('<IsTruncated>false</IsTruncated>').nextToken).toBeNull();
  });
});

describe('фото в карточке (Photo 3)', () => {
  const SET = '33333333-3333-4333-8333-333333333333';
  const CARD = '44444444-4444-4444-8444-444444444444';
  const KEY = 'p/0f0e8a3c-1b2d-4e5f-8a9b-0c1d2e3f4a5b.jpg';

  function recorder(rowsFor = () => []) {
    const calls = [];
    const sql = (strings, ...values) => {
      const text = strings.join('?');
      calls.push({ text, values });
      return Promise.resolve(rowsFor(text));
    };
    return { sql, calls };
  }

  it('updateCard: ключ записывается, removeImage обнуляет, чужой адрес — игнор', async () => {
    const { updateCard } = await import('../_handlers/data/sets.js');
    const { sql, calls } = recorder((t) => (/UPDATE cards/.test(t) ? [{ id: CARD }] : []));
    await updateCard(sql, ME, { cardId: CARD, data: { frontImage: KEY } });
    await updateCard(sql, ME, { cardId: CARD, data: { removeImage: true } });
    await updateCard(sql, ME, { cardId: CARD, data: { frontImage: 'https://evil.example/a.jpg' } });
    const ups = calls.filter((c) => /UPDATE cards/.test(c.text));
    expect(ups[0].values).toContain(KEY);
    expect(ups[0].values).toContain(false);
    expect(ups[1].values).toContain(true);
    expect(ups[2].values).not.toContain('https://evil.example/a.jpg');
  });

  it('insertCards: в базу уходит только наш ключ', async () => {
    const { insertCards } = await import('../_handlers/data/sets.js');
    const { sql, calls } = recorder((t) => (/FROM card_sets/.test(t) ? [{ id: SET }] : []));
    await insertCards(sql, ME, [
      { id: CARD, setId: SET, frontText: 'cat', backText: 'кошка', frontImage: KEY },
      {
        id: '55555555-5555-4555-8555-555555555555',
        setId: SET,
        frontText: 'dog',
        backText: 'собака',
        frontImage: 'http://x/y.png',
      },
    ]);
    const ins = calls.find((c) => /INSERT INTO cards/.test(c.text));
    const rows = JSON.parse(ins.values[0]);
    expect(rows[0].image_url).toBe(KEY);
    expect(rows[1].image_url).toBeNull();
  });
});

describe('уборщик (Photo 5)', () => {
  const NOW = Date.parse('2026-12-10T00:00:00Z');
  const DAY = 24 * 60 * 60 * 1000;
  const k = (n) => `p/00000000-0000-4000-8000-${String(n).padStart(12, '0')}.jpg`;

  function setup({ objects, used = [], inTests = [] }) {
    const deleted = [];
    const r2 = {
      listObjects: async (_cfg, { continuationToken }) =>
        continuationToken
          ? { items: objects.slice(2), nextToken: null }
          : { items: objects.slice(0, 2), nextToken: objects.length > 2 ? 'next' : null },
      deleteObject: async (_cfg, key) => {
        deleted.push(key);
      },
    };
    const calls = [];
    const sql = (strings, ...values) => {
      const text = strings.join('?');
      calls.push({ text, values });
      if (/unnest/.test(text))
        return Promise.resolve(values[0].filter((x) => used.includes(x)).map((x) => ({ k: x })));
      if (/jsonb_path_query/.test(text)) {
        const keys = values[values.length - 1];
        return Promise.resolve(keys.filter((x) => inTests.includes(x)).map((x) => ({ k: x })));
      }
      return Promise.resolve([]);
    };
    return { r2, sql, deleted, calls };
  }

  const objects = [
    { key: k(1), lastModified: NOW - 3 * DAY }, // старый, без ссылок → удалить
    { key: k(2), lastModified: NOW - 3 * DAY }, // старый, есть ссылка → оставить
    { key: k(3), lastModified: NOW - 1 * DAY }, // свежий → оставить
    { key: 'test.png', lastModified: NOW - 9 * DAY }, // не наш ключ → не трогать
  ];

  it('без PHOTO_GC_DELETE — только считает', async () => {
    const { r2, sql, deleted } = setup({ objects, used: [k(2)] });
    const r = await photoGc(sql, { env: ENV, now: NOW, r2 });
    expect(r).toEqual({ dryRun: true, listed: 4, old: 2, orphans: 1, deleted: 0 });
    expect(deleted).toEqual([]);
  });

  it('с PHOTO_GC_DELETE=1 удаляет только старые ключи без ссылок', async () => {
    const { r2, sql, deleted, calls } = setup({ objects, used: [k(2)] });
    const r = await photoGc(sql, { env: { ...ENV, PHOTO_GC_DELETE: '1' }, now: NOW, r2 });
    expect(r.deleted).toBe(1);
    expect(deleted).toEqual([k(1)]);
    expect(calls.some((c) => /DELETE FROM photo_uploads/.test(c.text))).toBe(true);
  });

  it('ссылкой считается и фото оборота (Editor 3)', async () => {
    const { sql, calls, r2 } = setup({ objects });
    await photoGc(sql, { env: ENV, now: NOW, r2 });
    const q = calls.find((c) => /unnest/.test(c.text));
    expect(q.text).toMatch(/c\.back_image_url = k/);
    expect(q.text).toMatch(/lc\.back_image_url = k/);
  });
});

describe('уборщик и картинки тестов (Tests 67)', () => {
  const NOW = Date.parse('2026-12-17T00:00:00Z');
  const DAY = 24 * 60 * 60 * 1000;
  const k = (n) => `p/00000000-0000-4000-8000-${String(n).padStart(12, '0')}.jpg`;
  const run = async ({ inTests }) => {
    const deleted = [];
    const calls = [];
    const r2 = {
      listObjects: async () => ({
        items: [
          { key: k(1), lastModified: NOW - 3 * DAY }, // картинка вопроса в тесте
          { key: k(2), lastModified: NOW - 3 * DAY }, // убрана из теста → удалить
        ],
        nextToken: null,
      }),
      deleteObject: async (_cfg, key) => deleted.push(key),
    };
    const sql = (strings, ...values) => {
      const text = strings.join('?');
      calls.push({ text, values });
      if (/jsonb_path_query/.test(text)) {
        const keys = values[values.length - 1];
        return Promise.resolve(keys.filter((x) => inTests.includes(x)).map((x) => ({ k: x })));
      }
      return Promise.resolve([]);
    };
    await photoGc(sql, { env: { ...ENV, PHOTO_GC_DELETE: '1' }, now: NOW, r2 });
    return { deleted, calls };
  };

  it('картинка из теста или снимка не удаляется, убранная из теста — удаляется', async () => {
    const { deleted, calls } = await run({ inTests: [k(1)] });
    expect(deleted).toEqual([k(2)]);
    const q = calls.find((c) => /jsonb_path_query/.test(c.text));
    expect(q.text).toContain('FROM worksheets');
    expect(q.text).toContain('worksheet_snapshot');
    expect(q.values).toContain('$.variants[*].exercises[*].items[*].image.key');
  });
});

describe('жалоба на фото и удаление админом (Photo 17)', () => {
  const CARD = '44444444-4444-4444-8444-444444444444';
  const KEY = 'p/0f0e8a3c-1b2d-4e5f-8a9b-0c1d2e3f4a5b.jpg';

  function sqlFor({ image = KEY, backImage = null, admin = false, updated = 2 } = {}) {
    const calls = [];
    const sql = (strings, ...values) => {
      const text = strings.join('?');
      calls.push({ text, values });
      if (/SELECT front, image_url, back_image_url FROM cards/.test(text))
        return Promise.resolve(
          image === undefined ? [] : [{ front: 'cat', image_url: image, back_image_url: backImage }]
        );
      if (/AS n/.test(text)) return Promise.resolve([{ n: 0 }]);
      if (/SELECT teacher FROM users/.test(text)) return Promise.resolve([{ teacher: false }]);
      if (/INSERT INTO app_feedback/.test(text)) return Promise.resolve([{ id: 'f1' }]);
      if (/SELECT is_admin/.test(text)) return Promise.resolve([{ is_admin: admin }]);
      if (/UPDATE cards\s/.test(text))
        return Promise.resolve(Array.from({ length: updated }, (_, i) => ({ id: i })));
      return Promise.resolve([]);
    };
    return { sql, calls };
  }

  it('reportPhoto пишет обращение с ключом и адресом фото', async () => {
    const { reportPhoto } = await import('../_handlers/data/photos.js');
    const { sql, calls } = sqlFor();
    expect(await reportPhoto(sql, ME, { cardId: CARD }, null, ENV)).toBe(true);
    const ins = calls.find((c) => /INSERT INTO app_feedback/.test(c.text));
    const message = ins.values.find((v) => typeof v === 'string' && v.includes('Ключ:'));
    expect(message).toContain(`Ключ: ${KEY}`);
    expect(message).toContain(`https://pub-test.r2.dev/${KEY}`);
  });

  it('reportPhoto side=back жалуется на фото оборота', async () => {
    const { reportPhoto } = await import('../_handlers/data/photos.js');
    const BACK = 'p/1f0e8a3c-1b2d-4e5f-8a9b-0c1d2e3f4a5b.jpg';
    const { sql, calls } = sqlFor({ backImage: BACK });
    expect(await reportPhoto(sql, ME, { cardId: CARD, side: 'back' }, null, ENV)).toBe(true);
    const ins = calls.find((c) => /INSERT INTO app_feedback/.test(c.text));
    const message = ins.values.find((v) => typeof v === 'string' && v.includes('Ключ:'));
    expect(message).toContain(`Ключ: ${BACK}`);
    expect(message).toContain('фото оборота');
  });

  it('adminRemovePhoto убирает ключ с обеих сторон', async () => {
    const { adminRemovePhoto } = await import('../_handlers/data/photos.js');
    const { sql, calls } = sqlFor({ admin: true });
    await adminRemovePhoto(sql, ME, { key: KEY });
    const upd = calls.find((c) => /UPDATE cards\s/.test(c.text));
    expect(upd.text).toMatch(/back_image_url = CASE/);
    expect(upd.text).toMatch(/OR back_image_url = /);
  });

  it('reportPhoto: у карточки нет нашего фото → 404', async () => {
    const { reportPhoto } = await import('../_handlers/data/photos.js');
    await expect(
      reportPhoto(sqlFor({ image: null }).sql, ME, { cardId: CARD }, null, ENV)
    ).rejects.toMatchObject({ status: 404 });
  });

  it('adminRemovePhoto: только админ, только наш ключ', async () => {
    const { adminRemovePhoto } = await import('../_handlers/data/photos.js');
    await expect(adminRemovePhoto(sqlFor().sql, ME, { key: KEY })).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      adminRemovePhoto(sqlFor({ admin: true }).sql, ME, { key: 'https://x/y.jpg' })
    ).rejects.toMatchObject({ status: 400 });
    expect(await adminRemovePhoto(sqlFor({ admin: true }).sql, ME, { key: KEY })).toEqual({
      cards: 2,
      library: 0,
    });
  });
});

describe('reportTestImage (Tests 69)', () => {
  const HW = '22222222-2222-4222-8222-222222222222';
  const KEY = 'p/33333333-3333-4333-8333-333333333333.jpg';
  function sqlWith(homework) {
    const calls = [];
    const sql = (strings, ...values) => {
      const text = strings.join('?');
      calls.push({ text, values });
      if (/FROM homework h/.test(text)) return Promise.resolve(homework ? [homework] : []);
      if (/COUNT/.test(text)) return Promise.resolve([{ n: 0 }]);
      return Promise.resolve([{ id: 1 }]);
    };
    return { sql, calls };
  }

  it('плохой ключ — 400', async () => {
    const { sql } = sqlWith({ title: 'T' });
    await expect(
      reportTestImage(sql, ME, { homeworkId: HW, key: 'a/x.jpg' })
    ).rejects.toMatchObject({
      status: 400,
    });
  });

  it('картинки нет в задании ученика — 404', async () => {
    const { sql } = sqlWith(null);
    await expect(reportTestImage(sql, ME, { homeworkId: HW, key: KEY })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('жалоба уходит в поддержку с названием теста и ссылкой', async () => {
    const { sql, calls } = sqlWith({ title: 'Present Simple' });
    await reportTestImage(sql, ME, { homeworkId: HW, key: KEY }, null, ENV);
    const insert = calls.find((c) => /INSERT/.test(c.text));
    const text = JSON.stringify(insert?.values ?? []);
    expect(text).toContain('Жалоба на картинку в тесте «Present Simple»');
    expect(text).toContain(`https://pub-test.r2.dev/${KEY}`);
  });
});
