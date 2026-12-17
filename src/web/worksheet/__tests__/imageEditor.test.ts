/**
 * Картинки в вопросах в редакторе (plan/new/test_builder.md, этап 14): правка строкой не теряет
 * картинку (Tests 66).
 */
import { describe, expect, it } from '@jest/globals';
import { linesToItems } from '../editorLogic';
import { parseMarkup, type Content } from '../model';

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
