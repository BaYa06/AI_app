/**
 * Модель и разметка теста с пропусками (plan/new/test_builder.md, Tests 2).
 * Чистые функции: сеть и база не нужны.
 */
import { describe, expect, it } from '@jest/globals';

import {
  LIMITS,
  copyVariant,
  emptyContent,
  findGap,
  gapRules,
  isGap,
  listGaps,
  makeIdFactory,
  nextVariantId,
  parseMarkup,
  recommendedMinutes,
  stats,
  studentView,
  summarize,
  toMarkup,
  validate,
} from '../_worksheet/model.js';

// Начало листа «Perfekt с haben» (plan/new/test_builder.md) — как его вставит учитель
const SHEET = `
# Regelmäßige Verben mit haben
> Вставь haben в нужной форме и Partizip II глагола из скобок.
1. Du [hast] zwei Jahre Englisch [gelernt]. (lernen)
2. Sie (Sg.) [hat] in der Schule Spanisch [gelernt]. (lernen)
3) Wir [haben] gestern viel Musik [gehört]. (hören)
4. [Habt] ihr gestern auch viel Musik [gehört]? (hören)
11. Wo [hast] du [studiert]? (studieren)

# Unregelmäßige Verben und Mischverben
1. Die Schüler [haben] den komplizierten Text {gelesen|gelest|gelesst|lesen}. (lesen)
2. Der Chef [hat/hatte] sehr lange {gesprochen|gesprecht|sprach}. (sprechen)
`;

const doc = (exercises, lang = 'de') => ({ v: 1, lang, variants: [{ id: 'A', exercises }] });

const textOf = (item) => item.parts.map((p) => (isGap(p) ? '_' : p)).join('');

describe('parseMarkup', () => {
  const { exercises, errors } = parseMarkup(SHEET);

  it('разбирает лист на упражнения, задание и предложения без ошибок', () => {
    expect(errors).toEqual([]);
    expect(exercises.map((e) => e.title)).toEqual([
      'Regelmäßige Verben mit haben',
      'Unregelmäßige Verben und Mischverben',
    ]);
    expect(exercises[0].instruction).toBe(
      'Вставь haben в нужной форме и Partizip II глагола из скобок.'
    );
    expect(exercises[0].items).toHaveLength(5);
    expect(exercises[1].items).toHaveLength(2);
  });

  it('убирает номер строки и выносит подсказку в конце', () => {
    const [first, , third] = exercises[0].items;
    expect(textOf(first)).toBe('Du _ zwei Jahre Englisch _.');
    expect(first.hint).toBe('lernen');
    expect(textOf(third)).toBe('Wir _ gestern viel Musik _.');
    expect(third.hint).toBe('hören');
  });

  it('скобки внутри предложения — не подсказка', () => {
    const second = exercises[0].items[1];
    expect(textOf(second)).toBe('Sie (Sg.) _ in der Schule Spanisch _.');
    expect(second.hint).toBe('lernen');
    const noHint = parseMarkup('Sie (Sg.) [hat] Spanisch [gelernt].').exercises[0].items[0];
    expect(noHint.hint).toBeUndefined();
    expect(textOf(noHint)).toBe('Sie (Sg.) _ Spanisch _.');
  });

  it('[a/b] — пишет сам с несколькими ответами, {a|b|c} — выбор, первый верный', () => {
    const item = exercises[1].items[1];
    const [write, choice] = item.parts.filter(isGap);
    expect(write).toMatchObject({ kind: 'write', answers: ['hat', 'hatte'] });
    expect(choice).toMatchObject({
      kind: 'choice',
      options: ['gesprochen', 'gesprecht', 'sprach'],
      correct: 0,
      shuffle: true,
    });
  });

  it('id пропусков уникальны и не пересекаются с документом, куда вставляем', () => {
    const all = exercises.flatMap((e) =>
      e.items.flatMap((i) => i.parts.filter(isGap).map((g) => g.gap))
    );
    expect(new Set(all).size).toBe(all.length);

    const target = doc(exercises);
    const more = parseMarkup('Ich [habe] [gespielt]. (spielen)', { ids: makeIdFactory(target) });
    const newIds = more.exercises[0].items[0].parts.filter(isGap).map((g) => g.gap);
    expect(newIds.some((id) => all.includes(id))).toBe(false);
  });

  it('упражнение, где все пропуски — выбор, получает defaultKind choice', () => {
    const { exercises: ex } = parseMarkup('# A\nX {a|b}.\n# B\nY [c] {d|e}.');
    expect(ex.map((e) => e.defaultKind)).toEqual(['choice', 'write']);
  });

  it('предложения без заголовка попадают в «Упражнение 1»', () => {
    const { exercises: ex } = parseMarkup('She [has] [been] here. (be)');
    expect(ex[0].title).toBe('Упражнение 1');
    expect(ex[0].items[0].parts.filter(isGap).map((g) => g.answers[0])).toEqual(['has', 'been']);
  });

  it('битые строки пропускаются с понятной ошибкой и номером строки', () => {
    const { exercises: ex, errors: errs } = parseMarkup(
      [
        'Gut [hast.',
        'Ohne Lücke.',
        'Leer [ ] hier.',
        'Ein {a} nur.',
        'Zu ] viel.',
        'In [a{b}] drin.',
        'Richtig [ok].',
      ].join('\n')
    );
    expect(errs.map((e) => [e.line, e.code])).toEqual([
      [1, 'unclosed'],
      [3, 'empty_gap'],
      [4, 'few_options'],
      [5, 'stray_close'],
      [6, 'nested'],
    ]);
    expect(errs[0].message).toMatch(/^Строка 1: /);
    // «Ohne Lücke.» — строка без пропуска (Tests 47), а не ошибка: в упражнении есть вопрос
    expect(ex[0].items).toHaveLength(2);
    expect(ex[0].items[0]).toMatchObject({ parts: ['Ohne Lücke.'], context: true });
  });
});

describe('toMarkup', () => {
  it('разметка → документ → разметка даёт тот же текст', () => {
    const first = parseMarkup(SHEET).exercises;
    const again = parseMarkup(toMarkup(first)).exercises;
    expect(toMarkup(again)).toBe(toMarkup(first));
    expect(again.map((e) => e.items.map(textOf))).toEqual(first.map((e) => e.items.map(textOf)));
  });

  it('верный вариант выбора выходит первым, даже если отмечен не первый', () => {
    const ex = [
      {
        id: 'e1',
        title: 'T',
        instruction: '',
        items: [
          {
            id: 'i1',
            parts: [
              'Er ',
              { gap: 'g1', kind: 'choice', options: ['b', 'a', 'c'], correct: 1 },
              '.',
            ],
          },
        ],
      },
    ];
    expect(toMarkup(ex)).toBe('# T\nEr {a|b|c}.');
  });
});

describe('listGaps, stats, recommendedMinutes', () => {
  const variant = doc(parseMarkup(SHEET).exercises).variants[0];

  it('нумерует пропуски сквозь упражнения', () => {
    const gaps = listGaps(variant);
    expect(gaps).toHaveLength(14);
    expect(gaps[5]).toMatchObject({ number: 6, exercise: 1, item: 3 });
    expect(gaps[10]).toMatchObject({ number: 11, exercise: 2, item: 1 });
  });

  it('считает «пишет» и «выбор» и советует время', () => {
    expect(stats(variant)).toEqual({
      exercises: 2,
      items: 7,
      gaps: 14,
      write: 12,
      choice: 2,
      bank: 0,
      order: 0,
      maxPoints: 14,
    });
    // 12 × 30 с + 2 × 15 с = 390 с → 7 мин
    expect(recommendedMinutes(variant)).toBe(7);
    expect(recommendedMinutes({ exercises: [] })).toBe(1);
  });
});

describe('gapRules', () => {
  it('по умолчанию: регистр не важен, умлауты у немецкого, без полбалла', () => {
    expect(gapRules({}, 'de')).toEqual({ caseSensitive: false, umlaut: true, typoHalf: false });
    expect(gapRules({}, 'en')).toEqual({ caseSensitive: false, umlaut: false, typoHalf: false });
  });

  it('у английского умлаутов нет, даже если в rules включены', () => {
    expect(gapRules({ rules: { umlaut: true, typoHalf: true } }, 'en')).toMatchObject({
      umlaut: false,
      typoHalf: true,
    });
  });
});

describe('validate', () => {
  const good = () => doc(parseMarkup(SHEET).exercises);

  it('лист без ошибок проходит', () => {
    expect(validate(good())).toEqual([]);
  });

  it('пустой тест и чужой язык', () => {
    expect(validate(null).map((e) => e.code)).toEqual(['bad_content']);
    const c = emptyContent('fr');
    expect(validate(c).map((e) => e.code)).toEqual(['bad_lang', 'no_exercises']);
  });

  it('выбор: нет верного, повторы, мало и много вариантов — с адресом', () => {
    const c = good();
    const gaps = listGaps(c.variants[0]).map((g) => g.gap);
    const choice = gaps.find((g) => g.kind === 'choice');
    choice.correct = 7;
    expect(validate(c).map((e) => e.code)).toEqual(['no_correct']);
    expect(validate(c)[0].message).toBe(
      'Вариант A, упражнение 2, предложение 1: не отмечен верный вариант'
    );

    choice.correct = 0;
    choice.options = ['gelesen', 'Gelesen '];
    expect(validate(c).map((e) => e.code)).toEqual(['dup_option']);
    choice.options = ['gelesen'];
    expect(validate(c).map((e) => e.code)).toEqual(['options_count']);
    choice.options = ['a', 'b', 'c', 'd', 'e']; // до 5 — можно (решение 24)
    expect(validate(c).map((e) => e.code)).toEqual([]);
    choice.options = ['a', 'b', 'c', 'd', 'e', 'f'];
    expect(validate(c).map((e) => e.code)).toEqual(['options_count']);
  });

  it('пишет сам: пустой ответ, длинный ответ, неизвестный вид', () => {
    const c = good();
    const [g1, g2, g3] = listGaps(c.variants[0]).map((g) => g.gap);
    g1.answers = ['  '];
    g2.answers = ['x'.repeat(LIMITS.answer + 1)];
    g3.kind = 'drag';
    expect(validate(c).map((e) => e.code)).toEqual(['no_answer', 'long_answer', 'bad_kind']);
  });

  it('повторный id пропуска между вариантами и повторная буква варианта', () => {
    const c = good();
    c.variants.push(JSON.parse(JSON.stringify(c.variants[0])));
    const codes = validate(c).map((e) => e.code);
    expect(codes).toContain('bad_variant_id');
    expect(codes).toContain('dup_gap_id');
  });

  it('предложение без пропуска и упражнение без предложений', () => {
    const c = good();
    c.variants[0].exercises[0].items[0].parts = ['Nur Text.'];
    c.variants[0].exercises[1].items = [];
    expect(validate(c).map((e) => e.code)).toEqual(['no_gap', 'no_items']);
  });

  it('лимит пропусков на вариант', () => {
    const line = Array.from({ length: 10 }, () => '[a]').join(' ');
    const text = Array.from({ length: 31 }, () => line).join('\n');
    expect(validate(doc(parseMarkup(text).exercises)).map((e) => e.code)).toEqual([
      'too_many_gaps',
    ]);
  });
});

describe('nextVariantId', () => {
  it('A → B, после E вариантов нет', () => {
    expect(nextVariantId(emptyContent())).toBe('B');
    const full = { variants: ['A', 'B', 'C', 'D', 'E'].map((id) => ({ id, exercises: [] })) };
    expect(nextVariantId(full)).toBeNull();
  });
});

describe('studentView', () => {
  const variant = doc(parseMarkup(SHEET).exercises).variants[0];

  it('не отдаёт ответы, верный вариант и правила', () => {
    const json = JSON.stringify(studentView(variant, 42));
    expect(json).not.toMatch(/"answers"|"correct"|"rules"|"accepted"/);
    expect(json).not.toContain('gelernt');
    expect(json).toContain('lernen'); // подсказка остаётся
  });

  it('варианты выбора с исходными номерами, порядок стабилен для одного ученика', () => {
    const gap = (view) =>
      view.exercises[1].items[0].parts.find((p) => isGap(p) && p.kind === 'choice');
    const a = gap(studentView(variant, 42));
    expect(a.options.map((o) => o.i).sort()).toEqual([0, 1, 2, 3]);
    expect(gap(studentView(variant, 42)).options).toEqual(a.options);
    const orders = new Set(
      [1, 2, 3, 4, 5, 6, 7, 8].map((s) =>
        gap(studentView(variant, s))
          .options.map((o) => o.i)
          .join()
      )
    );
    expect(orders.size).toBeGreaterThan(1);
  });

  it('shuffle: false — исходный порядок', () => {
    const c = JSON.parse(JSON.stringify(variant));
    const g = c.exercises[1].items[0].parts.find((p) => isGap(p) && p.kind === 'choice');
    g.shuffle = false;
    const view = studentView(c, 42).exercises[1].items[0].parts.find(
      (p) => isGap(p) && p.kind === 'choice'
    );
    expect(view.options.map((o) => o.text)).toEqual(['gelesen', 'gelest', 'gelesst', 'lesen']);
  });
});

describe('summarize, copyVariant, findGap', () => {
  const content = () => doc(parseMarkup(SHEET).exercises);

  it('сводка — по первому варианту и число вариантов', () => {
    expect(summarize(content())).toEqual({
      lang: 'de',
      variants: 1,
      exercises: 2,
      items: 7,
      gaps: 14,
      write: 12,
      choice: 2,
      bank: 0,
      order: 0,
      maxPoints: 14,
    });
  });

  it('копия варианта: новая буква, новые id, без «засчитано всем», исходник не меняется', () => {
    const c = content();
    listGaps(c.variants[0])[0].gap.accepted = ['hats'];
    const before = JSON.stringify(c);
    const { content: next, variantId } = copyVariant(c, 'A');
    expect(JSON.stringify(c)).toBe(before);
    expect(variantId).toBe('B');
    expect(validate(next)).toEqual([]);
    const b = next.variants[1];
    expect(listGaps(b)[0].gap.accepted).toBeUndefined();
    expect(toMarkup(b.exercises)).toBe(toMarkup(c.variants[0].exercises));
  });

  it('копии нет, если варианта нет или буквы кончились', () => {
    expect(copyVariant(content(), 'Z')).toBeNull();
    let c = content();
    for (let i = 0; i < 4; i++) {
      c = copyVariant(c, 'A').content;
    }
    expect(c.variants.map((v) => v.id)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(copyVariant(c, 'A')).toBeNull();
  });

  it('findGap ищет во всех вариантах', () => {
    const c = copyVariant(content(), 'A').content;
    const last = listGaps(c.variants[1]).at(-1).gap;
    expect(findGap(c, last.gap)).toEqual({ variant: c.variants[1], gap: last, bank: false });
    expect(findGap(c, 'g999')).toBeNull();
  });
});
