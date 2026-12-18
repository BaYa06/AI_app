/** Текст для чтения (plan/new/test_builder.md, Tests 73, этап 15) */
import { describe, expect, it } from '@jest/globals';
import {
  APP_LEVELS,
  LIMITS,
  copyVariant,
  parseMarkup,
  recommendedMinutes,
  requiredLevel,
  studentView,
  toMarkup,
  validate,
} from '../_worksheet/model.js';
import { studentReview } from '../_worksheet/results.js';
import { TEXT_PATH } from '../_worksheet/paths.js';
import { minAppVersionOf, PUSH_TYPES, WORKSHEET_V6_MIN_APP_VERSION } from '../push/_registry.js';

const MARKUP = `# Anna
> Lies den Text.
>> # Annas Woche
>> Anna wohnt seit zwei Jahren in Berlin.
>> Sie arbeitet in einem Café.
>>
>> Am Wochenende fährt sie nach Hamburg.
Anna wohnt in Berlin. = T
Anna hat einen Hund. = ?`;

const doc = (markup = MARKUP) => ({
  v: 1,
  lang: 'de',
  variants: [{ id: 'A', exercises: parseMarkup(markup, { lang: 'de' }).exercises }],
});

describe('разметка «>>»', () => {
  it('заголовок, строки и пустая строка между абзацами', () => {
    const ex = doc().variants[0].exercises[0];
    expect(ex.text).toEqual({
      title: 'Annas Woche',
      body: 'Anna wohnt seit zwei Jahren in Berlin.\nSie arbeitet in einem Café.\n\nAm Wochenende fährt sie nach Hamburg.',
    });
    expect(ex.instruction).toBe('Lies den Text.');
    expect(ex.mode).toBe('tf');
    expect(ex.items).toHaveLength(2);
  });

  it('toMarkup → parseMarkup без потерь («Вставить текст» поверх)', () => {
    const ex = doc().variants[0].exercises;
    const again = parseMarkup(toMarkup(ex), { lang: 'de' }).exercises;
    expect(again[0].text).toEqual(ex[0].text);
  });

  it('без заголовка и до первого «#» — тоже текст', () => {
    const ex = parseMarkup('>> Ich bin Anna.\nIch [bin] Anna.').exercises[0];
    expect(ex.text).toEqual({ body: 'Ich bin Anna.' });
    expect(ex.items).toHaveLength(1);
  });

  it('«>» без второй скобки — по-прежнему задание', () => {
    const ex = parseMarkup('# A\n> Вставь слово.\nIch [bin] hier.').exercises[0];
    expect(ex.text).toBeUndefined();
    expect(ex.instruction).toBe('Вставь слово.');
  });
});

describe('проверка и уровень', () => {
  const codes = (c) => validate(c).map((e) => e.code);

  it('тест с текстом проходит; уровень 6; jsonpath ищет text', () => {
    const c = doc();
    expect(validate(c)).toEqual([]);
    expect(requiredLevel(c)).toBe(APP_LEVELS.text);
    expect(TEXT_PATH).toContain('@.text');
  });

  it('пустой, длинный текст, длинный заголовок, текст вместе с аудио — ошибки', () => {
    const c = doc();
    const ex = c.variants[0].exercises[0];
    ex.text = { body: '  ' };
    expect(codes(c)).toContain('bad_text');
    ex.text = { body: 'x'.repeat(LIMITS.text + 1) };
    expect(codes(c)).toContain('long_text');
    ex.text = { title: 'x'.repeat(LIMITS.textTitle + 1), body: 'ok' };
    expect(codes(c)).toContain('long_text_title');
    ex.text = { body: 'ok' };
    ex.audio = {
      key: 's/0b6f2a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b.mp3',
      durationSec: 30,
      plays: 2,
    };
    expect(codes(c)).toContain('audio_and_text');
  });

  it('совет по времени учитывает чтение', () => {
    const c = doc();
    const before = recommendedMinutes(c.variants[0]);
    c.variants[0].exercises[0].text.body = 'x'.repeat(3000);
    expect(recommendedMinutes(c.variants[0])).toBeGreaterThan(before + 3);
  });
});

describe('ученик и копии', () => {
  it('studentView и studentReview отдают текст', () => {
    const c = doc();
    const view = studentView(c.variants[0], 1, { v: 6 });
    expect(view.exercises[0].text.title).toBe('Annas Woche');
    const review = studentReview(c, { variant_id: 'A', answers: {}, option_seed: 1 }, { v: 6 });
    expect(review.exercises[0].text.body).toContain('Berlin');
  });

  it('копия варианта хранит текст', () => {
    const { content, variantId } = copyVariant(doc(), 'A');
    const b = content.variants.find((v) => v.id === variantId);
    expect(b.exercises[0].text.title).toBe('Annas Woche');
    expect(validate(content)).toEqual([]);
  });

  it('пуш о тесте с текстом — только приложениям с текстом', () => {
    const def = PUSH_TYPES.worksheet_assigned;
    expect(minAppVersionOf(def, { text: true, image: true })).toBe(WORKSHEET_V6_MIN_APP_VERSION);
    expect(minAppVersionOf(def, { image: true })).not.toBe(WORKSHEET_V6_MIN_APP_VERSION);
  });
});
