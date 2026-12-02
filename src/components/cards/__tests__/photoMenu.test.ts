/**
 * Пункты меню фото стороны карточки (plan/new/card_editor.md, Editor 7).
 */
import { describe, expect, it, jest } from '@jest/globals';

jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

import { photoMenuItems } from '../photoMenu';

describe('photoMenuItems', () => {
  it('нет фото: камера и галерея, без «Убрать»', () => {
    expect(photoMenuItems({ hasPhoto: false, camera: true }).map((i) => i.id)).toEqual([
      'camera',
      'gallery',
    ]);
  });

  it('есть фото: «Убрать фото» последним и красным', () => {
    const items = photoMenuItems({ hasPhoto: true, camera: true });
    expect(items.map((i) => i.id)).toEqual(['camera', 'gallery', 'remove']);
    expect(items[2].destructive).toBe(true);
  });

  it('без камеры (веб на компьютере) — только галерея', () => {
    expect(photoMenuItems({ hasPhoto: false, camera: false }).map((i) => i.id)).toEqual([
      'gallery',
    ]);
  });
});
