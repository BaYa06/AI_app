/** Текст для чтения на телефоне (plan/new/test_builder.md, Tests 75) */
import { describe, expect, it } from '@jest/globals';
import { readingParagraphs, readingQuestionsLabel } from '../worksheet';

describe('текст для чтения', () => {
  it('абзацы — по пустой строке, строки внутри абзаца сохраняются', () => {
    expect(readingParagraphs('Eins.\nZwei.\n\n\nDrei.')).toEqual(['Eins.\nZwei.', 'Drei.']);
    expect(readingParagraphs('  ')).toEqual([]);
  });

  it('подпись вкладки вопросов не считает строки диалога без пропуска', () => {
    expect(readingQuestionsLabel([{}, { context: true }, {}])).toBe('Вопросы · 2');
    expect(readingQuestionsLabel([])).toBe('Вопросы');
  });
});
