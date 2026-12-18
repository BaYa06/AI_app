/**
 * Картинки в вопросах (plan/new/test_builder.md, этап 14, Tests 66): модель, проверка, вид
 * ученику и в разборе, копия варианта, уровень приложения.
 */
import { describe, expect, it } from '@jest/globals';
import {
  APP_LEVELS,
  LIMITS,
  copyVariant,
  imageKeys,
  parseMarkup,
  requiredLevel,
  studentView,
  validate,
} from '../_worksheet/model.js';
import { gapStats, studentReview } from '../_worksheet/results.js';
import { minAppVersionOf, PUSH_TYPES, WORKSHEET_V5_MIN_APP_VERSION } from '../push/_registry.js';

const KEY = (n = 0) => `p/${String(n).padStart(8, '0')}-1c3d-4e5f-8a9b-0c1d2e3f4a5b.jpg`;

const content = (markup = '# Was ist das?\nDas ist ein [Hund].\nDas ist eine [Katze].') => ({
  v: 1,
  lang: 'de',
  variants: [{ id: 'A', exercises: parseMarkup(markup).exercises }],
});
const codes = (c) => validate(c).map((e) => e.code);

describe('картинка у вопроса', () => {
  it('со своей картинкой и описанием тест проходит; уровень приложения 5', () => {
    const c = content();
    c.variants[0].exercises[0].items[0].image = { key: KEY(1), alt: 'Собака на траве' };
    expect(validate(c)).toEqual([]);
    expect(requiredLevel(c)).toBe(APP_LEVELS.image);
    expect(imageKeys(c)).toEqual([KEY(1)]);
  });

  it('чужой адрес, длинное описание, картинка у строки без пропуска и в «Собери» — ошибки', () => {
    const c = content();
    const items = c.variants[0].exercises[0].items;
    items[0].image = { key: 'https://evil.example/x.jpg' };
    items[1].image = { key: KEY(1), alt: 'x'.repeat(LIMITS.imageAlt + 1) };
    items.push({ id: 'ctx', parts: ['Nur Text.'], context: true, image: { key: KEY(2) } });
    expect(codes(c)).toEqual(expect.arrayContaining(['bad_image', 'long_alt', 'context_image']));

    const order = {
      v: 1,
      lang: 'de',
      variants: [
        {
          id: 'A',
          exercises: [
            {
              id: 'e1',
              title: 'Собери',
              mode: 'order',
              items: [
                {
                  id: 'i1',
                  kind: 'order',
                  prompt: 'У меня голод.',
                  words: ['Ich', 'habe', 'Hunger.'],
                  image: { key: KEY(1) },
                },
              ],
            },
          ],
        },
      ],
    };
    expect(codes(order)).toContain('bad_image');
  });

  it('плитки: картинка у каждого вопроса, текст может быть пустым; не в диалоге', () => {
    const c = content();
    const ex = c.variants[0].exercises[0];
    ex.imageLayout = 'tiles';
    ex.items[0].image = { key: KEY(1) };
    expect(codes(c)).toEqual(['no_image']);
    ex.items[1].image = { key: KEY(2) };
    ex.items[1].parts = ex.items[1].parts.filter((p) => typeof p !== 'string');
    expect(validate(c)).toEqual([]);
    ex.layout = 'dialog';
    expect(codes(c)).toContain('bad_image_layout');
    delete ex.layout;
    ex.imageLayout = 'grid';
    expect(codes(c)).toContain('bad_image_layout');
  });

  it(`не больше ${LIMITS.images} разных картинок на тест; одна картинка дважды — одна`, () => {
    const many = Array.from({ length: LIMITS.images + 1 }, (_, i) => `Das ist [${i}].`).join('\n');
    const c = content(`# Bilder\n${many}`);
    c.variants[0].exercises[0].items.forEach((it, i) => {
      it.image = { key: KEY(i) };
    });
    expect(codes(c)).toContain('too_many_images');
    c.variants[0].exercises[0].items.forEach((it) => {
      it.image = { key: KEY(7) };
    });
    expect(codes(c)).not.toContain('too_many_images');
  });
});

describe('ученик и разбор', () => {
  const withImages = () => {
    const c = content();
    const ex = c.variants[0].exercises[0];
    ex.imageLayout = 'above';
    ex.items[0].image = { key: KEY(1), alt: '  Собака  ' };
    ex.items[1].image = { key: KEY(2), alt: '' };
    return c;
  };

  it('studentView: картинка и вид; пустое описание не отдаём', () => {
    const view = studentView(withImages().variants[0], 7, { v: 5 });
    expect(view.exercises[0].imageLayout).toBe('above');
    expect(view.exercises[0].items[0].image).toEqual({ key: KEY(1), alt: 'Собака' });
    expect(view.exercises[0].items[1].image).toEqual({ key: KEY(2) });
  });

  it('studentReview: картинка в разборе', () => {
    const c = withImages();
    const review = studentReview(c, { variant_id: 'A', answers: {}, option_seed: 1 }, { v: 5 });
    expect(review.exercises[0].imageLayout).toBe('above');
    expect(review.exercises[0].items[0].image).toEqual({ key: KEY(1), alt: 'Собака' });
  });

  it('копия варианта ссылается на те же файлы', () => {
    const { content: c, variantId } = copyVariant(withImages(), 'A');
    const b = c.variants.find((v) => v.id === variantId);
    expect(b.exercises[0].items[0].image).toEqual({ key: KEY(1), alt: '  Собака  ' });
    expect(b.exercises[0].imageLayout).toBe('above');
    expect(validate(c)).toEqual([]);
  });
});

describe('пуш о тесте с картинками (Tests 66)', () => {
  it('только версиям с картинками', () => {
    const def = PUSH_TYPES.worksheet_assigned;
    expect(minAppVersionOf(def, { image: true, audio: true })).toBe(WORKSHEET_V5_MIN_APP_VERSION);
    expect(minAppVersionOf(def, { audio: true })).not.toBe(WORKSHEET_V5_MIN_APP_VERSION);
  });
});

describe('итоги у учителя (Tests 71)', () => {
  it('gapStats отдаёт ключ картинки вопроса, без картинки — нет поля', () => {
    const c = content();
    c.variants[0].exercises[0].items[0].image = { key: KEY(1) };
    const stats = gapStats(c, []);
    expect(stats[0].image).toBe(KEY(1));
    expect(stats[1]).not.toHaveProperty('image');
  });
});
