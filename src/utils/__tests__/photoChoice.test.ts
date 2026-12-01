/**
 * Вопрос с ответом-картинкой (plan/new/card_photos.md, Photo 12).
 */
import { describe, expect, it, jest } from '@jest/globals';

jest.mock('@/services/photos', () => ({
  photoUrl: (v?: string) => (v && v.startsWith('p/') ? `https://img/${v}` : null),
}));
jest.mock('@/config/features', () => ({ CARD_PHOTOS_ENABLED: true }));

import { isPictureSlot, pictureDistractors } from '../photoChoice';
import type { Card } from '@/types';

const card = (id: string, photo?: string) => ({ id, frontImage: photo }) as unknown as Card;
const first = (_c: Card, pool: Card[], n: number) => pool.slice(0, n);

describe('pictureDistractors', () => {
  const pool = [card('a', 'p/a'), card('b', 'p/b'), card('c', 'p/c'), card('d')];

  it('каждый третий вопрос', () => {
    expect([0, 1, 2, 3, 4, 5].map(isPictureSlot)).toEqual([false, false, true, false, false, true]);
  });

  it('3 варианта с фото, без карточки без фото', () => {
    const r = pictureDistractors(2, card('x', 'p/x'), pool, first, true);
    expect(r?.map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });

  it('не тот вопрос, нет фото у правильной, мало фото или флаг выключен → null', () => {
    expect(pictureDistractors(1, card('x', 'p/x'), pool, first, true)).toBeNull();
    expect(pictureDistractors(2, card('x'), pool, first, true)).toBeNull();
    expect(pictureDistractors(2, card('x', 'p/x'), pool.slice(1), first, true)).toBeNull();
    expect(pictureDistractors(2, card('x', 'p/x'), pool, first, false)).toBeNull();
  });

  it('одинаковые фото не повторяются и не совпадают с правильным', () => {
    const dup = [
      card('a', 'p/x'),
      card('b', 'p/b'),
      card('c', 'p/b'),
      card('d', 'p/d'),
      card('e', 'p/e'),
    ];
    const r = pictureDistractors(2, card('x', 'p/x'), dup, first, true);
    expect(r?.map((c) => c.frontImage)).toEqual(['p/b', 'p/d', 'p/e']);
  });
});
