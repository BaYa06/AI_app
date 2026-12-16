import { describe, expect, it } from '@jest/globals';
import { parseMarkup, type ChoiceGap, type Item } from '../model';
import { distractorErrorText, mergeDistractors, sentenceForAi } from '../editorLogic';

const choice = (options: string[], correct = 0): ChoiceGap => ({
  gap: 'g1',
  kind: 'choice',
  options,
  correct,
  shuffle: true,
});

describe('«Подобрать неверные (ИИ)» (Tests 22)', () => {
  it('предложение для ИИ: свой пропуск — ___, остальные — верные ответы', () => {
    const { exercises } = parseMarkup('Ich [habe] das Buch {gelesen|lesen}. (lesen)');
    const item = exercises[0].items[0] as Item;
    const target = item.parts.find((p) => typeof p !== 'string' && p.kind === 'choice');
    expect(sentenceForAi(item, (target as ChoiceGap).gap)).toBe('Ich habe das Buch ___.');
  });

  it('пустые поля заполняются, верный остаётся на месте', () => {
    expect(mergeDistractors(choice(['', 'gelesen'], 1), ['gelest', 'gelesst', 'lesen'])).toEqual(
      choice(['gelest', 'gelesen', 'gelesst', 'lesen'], 1)
    );
  });

  it('уже вписанные неверные сохраняются, добавляем до 4', () => {
    expect(mergeDistractors(choice(['gelesen', 'las']), ['gelest', 'gelesst', 'lesen'])).toEqual(
      choice(['gelesen', 'las', 'gelest', 'gelesst'])
    );
  });

  it('все 4 заполнены — повторное нажатие заменяет неверные', () => {
    expect(mergeDistractors(choice(['a', 'gelesen', 'b', 'c'], 1), ['x', 'y', 'z'])).toEqual(
      choice(['x', 'gelesen', 'y', 'z'], 1)
    );
  });

  it('ИИ дал меньше — сколько есть', () => {
    expect(mergeDistractors(choice(['gelesen', '']), ['gelest'])).toEqual(
      choice(['gelesen', 'gelest'])
    );
  });

  it('тексты ошибок', () => {
    expect(distractorErrorText('hourly_limit', 429)).toContain('на этот час');
    expect(distractorErrorText(undefined, 0)).toBe('Нет связи. Проверь интернет.');
  });
});
