/** Проверка черновика перед записью (Tests 4): «Собери предложение» без parts — тоже черновик */
import { describe, expect, it } from '@jest/globals';
import { draftProblem } from '../_handlers/worksheet/teacher.js';
import { parseMarkup } from '../_worksheet/model.js';

const doc = (markup) => ({
  v: 1,
  lang: 'de',
  variants: [{ id: 'A', exercises: parseMarkup(markup, { lang: 'de' }).exercises }],
});

describe('draftProblem', () => {
  it('пропуски и «Собери предложение» вместе — можно сохранить', () => {
    expect(draftProblem(doc('# A\nIch [bin] hier.\n\n# B\nЯ здесь. = Ich bin hier.'))).toBeNull();
  });

  it('строка без parts и без words — ошибка', () => {
    const c = doc('Ich [bin] hier.');
    c.variants[0].exercises[0].items.push({ id: 'x', kind: 'order' });
    expect(draftProblem(c)).toBe('content');
  });
});
