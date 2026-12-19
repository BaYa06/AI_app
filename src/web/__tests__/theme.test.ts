import { describe, expect, it } from '@jest/globals';
import { colors, teachColors } from '@/constants/colors';
import { skin } from '@/constants/skin';
import { courseColor } from '../theme';

// Контраст WCAG по двум цветам #RRGGBB
function lum(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe('тема кабинета', () => {
  it('ставится при импорте: палитра Apple и «кожа» desktop', () => {
    expect(colors.light.primary).toBe('#0071E3');
    expect(colors.dark.background).toBe('#000000');
    expect(skin.kind).toBe('desktop');
  });

  it('берёт только существующие токены', () => {
    for (const mode of ['light', 'dark'] as const) {
      for (const key of Object.keys(teachColors[mode])) expect(colors[mode]).toHaveProperty(key);
    }
  });

  it.each(['light', 'dark'] as const)('контраст ≥ 4,5 в теме %s', (mode) => {
    const c = colors[mode];
    expect(contrast(c.onPrimary, c.primaryFill)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.textPrimary, c.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.textSecondary, c.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.textSecondary, c.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.primary, c.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.successText, c.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.warningText, c.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.errorText, c.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('цвет курса — по порядку и по кругу', () => {
    expect(courseColor(0)).toBe('#5856D6');
    expect(courseColor(1)).toBe('#FF9500');
    expect(courseColor(7)).toBe(courseColor(0));
    expect(courseColor(-1)).toBe(courseColor(0));
    expect(courseColor(Number.NaN)).toBe(courseColor(0));
  });
});
