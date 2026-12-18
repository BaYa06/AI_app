/**
 * Картинки в вопросах в редакторе (plan/new/test_builder.md, этап 14): правка строкой не теряет
 * картинку (Tests 66).
 */
import { describe, expect, it } from '@jest/globals';
import {
  imageCountText,
  imageFileProblem,
  imagesAllowed,
  imagesLeft,
  imagesOn,
  imageUploadErrorText,
  insertItems,
  linesToItems,
  newImageItems,
  setImageLayout,
  setItemImage,
} from '../editorLogic';
import { LIMITS, parseMarkup, validate, type Content, type Item } from '../model';

const KEY = 'p/0b6f2a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b.jpg';

describe('картинка при правке строкой', () => {
  it('первое предложение правки сохраняет картинку прежнего', () => {
    const content: Content = {
      v: 1,
      lang: 'de',
      variants: [{ id: 'A', exercises: parseMarkup('# Bild\nDas ist ein [Hund].').exercises }],
    };
    const old = content.variants[0].exercises[0].items[0];
    const withImage = { ...old, image: { key: KEY, alt: 'Собака' } };
    const { items, errors } = linesToItems('Das ist ein [Pferd].', content, withImage as never);
    expect(errors).toEqual([]);
    expect(items[0].id).toBe(old.id);
    expect((items[0] as { image?: unknown }).image).toEqual({ key: KEY, alt: 'Собака' });
  });
});

const doc = (): Content => ({
  v: 1,
  lang: 'de',
  variants: [
    {
      id: 'A',
      exercises: parseMarkup('# Was ist das?\nDas ist ein [Hund].\nDas ist eine [Katze].')
        .exercises,
    },
  ],
});
const K = (n: number) => `p/${String(n).padStart(8, '0')}-1c3d-4e5f-8a9b-0c1d2e3f4a5b.jpg`;

describe('картинки в упражнении (Tests 68)', () => {
  it('включить, поставить картинку, описание, убрать; выключить — картинки уходят', () => {
    let c = doc();
    const ex = c.variants[0].exercises[0];
    expect(imagesAllowed(ex)).toBe(true);
    expect(imagesOn(ex)).toBe(false);
    c = setImageLayout(c, 'A', ex.id, 'above');
    expect(imagesOn(c.variants[0].exercises[0])).toBe(true);
    const itemId = ex.items[0].id;
    c = setItemImage(c, 'A', ex.id, itemId, { key: K(1), alt: '  ' });
    expect((c.variants[0].exercises[0].items[0] as Item).image).toEqual({ key: K(1) });
    c = setItemImage(c, 'A', ex.id, itemId, { key: K(1), alt: 'Собака' });
    expect(validate(c)).toEqual([]);
    expect(imageCountText(c)).toBe(`Картинок: 1 из ${LIMITS.images}`);
    expect(imagesLeft(c)).toBe(LIMITS.images - 1);
    c = setImageLayout(c, 'A', ex.id, undefined);
    const off = c.variants[0].exercises[0];
    expect(off.imageLayout).toBeUndefined();
    expect((off.items[0] as Item).image).toBeUndefined();
  });

  it('«Загрузить несколько»: по вопросу на картинку, в плитках — без текста', () => {
    let c = setImageLayout(doc(), 'A', doc().variants[0].exercises[0].id, 'tiles');
    const ex = c.variants[0].exercises[0];
    const items = newImageItems(c, ex, [K(2), K(3)], 'de');
    expect(items).toHaveLength(2);
    expect(items[0].id).not.toBe(items[1].id);
    expect((items[0] as Item).image).toEqual({ key: K(2) });
    c = insertItems(c, 'A', ex.id, items);
    // Ответы учитель допишет — пока ошибки «нет ответа» и «нет картинки» у старых вопросов
    const codes = validate(c).map((e) => e.code);
    expect(codes).toContain('no_answer');
    expect(codes).toContain('no_image');
  });

  it('«Верно / неверно»: новый вопрос с картинкой — утверждение с кнопками', () => {
    const c = doc();
    const ex = { ...c.variants[0].exercises[0], mode: 'tf' as const };
    const [item] = newImageItems(c, ex, [K(4)], 'de') as Item[];
    const gap = item.parts[0] as { kind: string; options: string[] };
    expect(gap.kind).toBe('choice');
    expect(gap.options[0]).toBe('Richtig');
  });

  it('файлы и ошибки', () => {
    expect(imageFileProblem({ name: 'IMG_1.HEIC', type: 'image/heic' })).toContain('JPG');
    expect(imageFileProblem({ name: 'a.pdf', type: 'application/pdf' })).toContain('картинка');
    expect(imageFileProblem({ name: 'a.png', type: 'image/png' })).toBeNull();
    expect(imageUploadErrorText('limit')).toContain('завтра');
    expect(imageUploadErrorText('blocked')).toContain('CORS');
    expect(imageUploadErrorText('blocked')).not.toContain('интернет');
    expect(imageUploadErrorText(undefined)).toContain('интернет');
  });
});
