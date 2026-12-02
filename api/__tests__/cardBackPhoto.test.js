/**
 * Фото на обороте карточки (plan/new/card_editor.md, Editor 2): ключ R2 пишется в
 * back_image_url, убирается флагом removeBackImage, чужие адреса не принимаются.
 */
import { describe, expect, it } from '@jest/globals';
import { insertCards, updateCard } from '../_handlers/data/sets.js';

const ME = '11111111-1111-4111-8111-111111111111';
const SET = '33333333-3333-4333-8333-333333333333';
const CARD = '44444444-4444-4444-8444-444444444444';
const KEY = 'p/0b8a2f1e-3c4d-4e5f-8a9b-0c1d2e3f4a5b.jpg';

function fakeSql(calls) {
  return (strings, ...values) => {
    const text = strings.join('?');
    calls.push({ text, values });
    if (/SELECT id FROM card_sets/.test(text)) return Promise.resolve([{ id: SET }]);
    if (/UPDATE cards/.test(text)) return Promise.resolve([{ id: CARD }]);
    return Promise.resolve([]);
  };
}

function insertedRow(calls) {
  const insert = calls.find((c) => /INSERT INTO cards/.test(c.text));
  expect(insert.text).toMatch(/back_image_url/);
  const json = insert.values.find((v) => typeof v === 'string' && v.startsWith('['));
  return JSON.parse(json)[0];
}

describe('insertCards: фото оборота', () => {
  it('ключ backImage уходит в back_image_url', async () => {
    const calls = [];
    await insertCards(fakeSql(calls), ME, [
      { id: CARD, setId: SET, frontText: 'scharf', backText: 'острый', backImage: KEY },
    ]);
    expect(insertedRow(calls).back_image_url).toBe(KEY);
  });

  it('чужой адрес и локальный файл не записываются', async () => {
    for (const backImage of ['https://evil.example/x.jpg', 'file:///var/photo.jpg']) {
      const calls = [];
      await insertCards(fakeSql(calls), ME, [
        { id: CARD, setId: SET, frontText: 'a', backText: 'b', backImage },
      ]);
      expect(insertedRow(calls).back_image_url).toBeNull();
    }
  });
});

describe('updateCard: фото оборота', () => {
  it('без новых полей старый клиент не трогает back_image_url', async () => {
    const calls = [];
    await updateCard(fakeSql(calls), ME, { cardId: CARD, data: { frontText: 'x' } });
    const update = calls.find((c) => /UPDATE cards/.test(c.text));
    expect(update.text).toMatch(/COALESCE\(\?, c\.back_image_url\)/);
    // removeBackImage = false, backImage = null → COALESCE оставит прежнее значение
    expect(update.values).toContain(false);
  });

  it('removeBackImage передаётся в запрос', async () => {
    const calls = [];
    await updateCard(fakeSql(calls), ME, { cardId: CARD, data: { removeBackImage: true } });
    const update = calls.find((c) => /UPDATE cards/.test(c.text));
    const idx = update.text
      .split('?')
      .findIndex((part) => /back_image_url = CASE WHEN\s*$/.test(part));
    expect(update.values[idx]).toBe(true);
  });

  it('backImage — ключ R2', async () => {
    const calls = [];
    await updateCard(fakeSql(calls), ME, { cardId: CARD, data: { backImage: KEY } });
    const update = calls.find((c) => /UPDATE cards/.test(c.text));
    expect(update.values).toContain(KEY);
  });
});
