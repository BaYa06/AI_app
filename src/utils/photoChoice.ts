/**
 * Вопросы с ответом-картинкой (plan/new/card_photos.md, Photo 12, правило 8):
 * «Выбери картинку» в Тесте и «На слух» с картинками.
 *
 * Такой вопрос — только если фото есть у правильной карточки и ещё у 3 вариантов, и не чаще
 * 1 из 3 вопросов: перевод словом остаётся основным упражнением.
 */
import type { Card } from '@/types';
import { photoUrl } from '@/services/photos';
import { CARD_PHOTOS_ENABLED } from '@/config/features';

/** Каждый третий вопрос порции может стать вопросом с картинками */
export function isPictureSlot(index: number): boolean {
  return index % 3 === 2;
}

function hasPhoto(card: Card): boolean {
  return photoUrl(card.frontImage) !== null;
}

/**
 * Неверные варианты-картинки или null (вопрос остаётся обычным).
 * pick — как подбирать похожие варианты (pickSimilarDistractors), пул уже без правильной карточки.
 * Карточки с тем же фото в варианты не берём: две одинаковые картинки — нечестный вопрос.
 */
export function pictureDistractors(
  index: number,
  correct: Card,
  pool: Card[],
  pick: (correct: Card, pool: Card[], count: number) => Card[],
  enabled = CARD_PHOTOS_ENABLED
): Card[] | null {
  if (!enabled || !isPictureSlot(index) || !hasPhoto(correct)) return null;
  const withPhotos = pool.filter(
    (c) => c.id !== correct.id && hasPhoto(c) && c.frontImage !== correct.frontImage
  );
  const unique: Card[] = [];
  const seen = new Set<string>();
  for (const c of withPhotos) {
    if (seen.has(c.frontImage!)) continue;
    seen.add(c.frontImage!);
    unique.push(c);
  }
  if (unique.length < 3) return null;
  const picked = pick(correct, unique, 3);
  return picked.length === 3 ? picked : null;
}
