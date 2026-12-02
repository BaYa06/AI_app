/**
 * Размер карточки в режиме «Карточки» по свободному месту на экране (study/layout.ts).
 */
import { describe, expect, it, jest } from '@jest/globals';

jest.mock('react-native', () => ({
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
  Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default },
  StyleSheet: { create: <T>(s: T) => s, hairlineWidth: 1 },
}));

import { cardSizeFor } from '../layout';

describe('cardSizeFor', () => {
  it('iPhone: вся ширина, высота не длиннее 1.6 ширины', () => {
    expect(cardSizeFor({ width: 358, height: 640 })).toEqual({ width: 358, height: 573 });
  });

  it('мало места по высоте — карточка ниже, но не меньше 320', () => {
    expect(cardSizeFor({ width: 343, height: 420 })).toEqual({ width: 343, height: 396 });
    expect(cardSizeFor({ width: 288, height: 300 })).toEqual({ width: 288, height: 276 });
  });

  it('iPad: ширина не больше 560', () => {
    expect(cardSizeFor({ width: 900, height: 1000 })).toEqual({ width: 560, height: 896 });
  });
});
