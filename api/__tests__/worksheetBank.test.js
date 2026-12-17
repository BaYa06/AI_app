/**
 * Банк слов (plan/new/test_builder.md, Tests 29): модель, что видит телефон, проверка, итоги.
 */
import { describe, expect, it } from '@jest/globals';

import { checkGap, scoreAnswers } from '../_worksheet/check.js';
import {
  LIMITS,
  bankWords,
  copyVariant,
  findGap,
  isBank,
  listGaps,
  parseMarkup,
  recommendedMinutes,
  stats,
  studentView,
  validate,
} from '../_worksheet/model.js';
import { gapStats, planAccept } from '../_worksheet/results.js';

// «Wir [haben] … [gehört]» — haben повторяется, как в ТЗ (две одинаковые плитки)
const SHEET = `
# Perfekt mit haben
1. Du [hast] zwei Jahre Englisch [gelernt]. (lernen)
2. Wir [haben] gestern viel Musik [gehört]. (hören)
3. Die Kinder [haben] Fußball [gespielt]. (spielen)
4. Er [hat] den Text {gelesen|gelest|lesen}. (lesen)
`;

const bankDoc = (distractors = ['habt', 'gehören'], lang = 'de') => {
  const { exercises } = parseMarkup(SHEET);
  exercises[0] = { ...exercises[0], mode: 'bank', bank: { distractors } };
  return { v: 1, lang, variants: [{ id: 'A', exercises }] };
};
const codes = (c) => validate(c).map((e) => e.code);

describe('банк слов: модель (Tests 29)', () => {
  it('слова банка: основная форма каждого «пишет» (повторы отдельно) + лишние; выбор не входит', () => {
    const ex = bankDoc().variants[0].exercises[0];
    expect(isBank(ex)).toBe(true);
    expect(bankWords(ex)).toEqual([
      'hast',
      'gelernt',
      'haben',
      'gehört',
      'haben',
      'gespielt',
      'hat',
      'habt',
      'gehören',
    ]);
  });

  it('основная форма — первая из нескольких верных', () => {
    const c = bankDoc([]);
    const gap = c.variants[0].exercises[0].items[0].parts.find((p) => p.gap);
    gap.answers = ['hast', 'hattest'];
    expect(bankWords(c.variants[0].exercises[0])[0]).toBe('hast');
  });

  it('validate: хороший банк — без ошибок; лишние — до 6, не пустые, без повторов', () => {
    expect(codes(bankDoc())).toEqual([]);
    expect(codes(bankDoc([]))).toEqual([]);
    expect(LIMITS.bankDistractors).toBe(6);
    expect(codes(bankDoc(['a', 'b', 'c', 'd', 'e', 'f', 'g']))).toEqual(['too_many_distractors']);
    expect(codes(bankDoc(['habt', ' ']))).toEqual(['empty_distractor']);
    expect(codes(bankDoc(['habt', 'Habt']))).toEqual(['dup_distractor']);
    expect(codes(bankDoc(['x'.repeat(61)]))).toEqual([]); // фраза банка до 150 (Tests 47)
    expect(codes(bankDoc(['x'.repeat(151)]))).toEqual(['long_answer']);
    const broken = bankDoc();
    broken.variants[0].exercises[0].bank = { distractors: 'habt' };
    expect(codes(broken)).toEqual(['bad_bank']);
  });

  it('validate: лишнее слово, которое засчиталось бы верным, — ошибка (и с умлаутом)', () => {
    expect(codes(bankDoc(['Gespielt']))).toEqual(['distractor_is_answer']);
    expect(codes(bankDoc(['gehoert']))).toEqual(['distractor_is_answer']);
    expect(validate(bankDoc(['gespielt']))[0].message).toContain('«gespielt» — это верный ответ');
  });

  it('validate: неизвестный способ и банк без пропусков «пишет»', () => {
    const c = bankDoc();
    c.variants[0].exercises[0].mode = 'cards';
    expect(codes(c)).toEqual(['bad_mode']);
    const onlyChoice = parseMarkup('# Wahl\n1. Er hat {gelesen|gelest}. (lesen)').exercises;
    onlyChoice[0] = { ...onlyChoice[0], mode: 'bank', bank: { distractors: [] } };
    expect(codes({ v: 1, lang: 'de', variants: [{ id: 'A', exercises: onlyChoice }] })).toEqual([
      'bank_no_gaps',
    ]);
  });

  it('listGaps помечает «пишет» в банке; выбор в банке остаётся выбором', () => {
    const gaps = listGaps(bankDoc().variants[0]);
    expect(gaps.filter((g) => g.bank)).toHaveLength(7);
    expect(gaps.find((g) => g.gap.kind === 'choice').bank).toBe(false);
  });

  it('цифры и совет по времени: банк — 15 с на пропуск, как выбор', () => {
    const v = bankDoc().variants[0];
    expect(stats(v)).toMatchObject({ gaps: 8, write: 7, choice: 1, bank: 7 });
    // 8 × 15 с = 120 с → 2 мин (без банка было бы 7 × 30 + 15 = 225 с → 4 мин)
    expect(recommendedMinutes(v)).toBe(2);
  });

  it('копия варианта сохраняет банк', () => {
    const out = copyVariant(bankDoc(), 'A');
    const ex = out.content.variants[1].exercises[0];
    expect(ex.mode).toBe('bank');
    expect(ex.bank.distractors).toEqual(['habt', 'gehören']);
    expect(codes(out.content)).toEqual([]);
  });
});

describe('банк слов: что видит телефон', () => {
  const view = (seed) => studentView(bankDoc().variants[0], seed).exercises[0];

  it('плитки: все слова банка, у каждой свой id, повторы — разные плитки; ответов нет', () => {
    const ex = view(7);
    expect(ex.mode).toBe('bank');
    expect(ex.hasExtra).toBe(true);
    expect(ex.bank.map((t) => t.text).sort()).toEqual(
      ['hast', 'gelernt', 'haben', 'gehört', 'haben', 'gespielt', 'hat', 'habt', 'gehören'].sort()
    );
    expect(new Set(ex.bank.map((t) => t.id)).size).toBe(9);
    // Пропуски — как обычно, без ответов
    const json = JSON.stringify(ex.items);
    expect(json).not.toContain('answers');
    expect(ex.items[0].parts[1]).toEqual({ gap: expect.any(String), kind: 'write' });
  });

  it('порядок плиток: тот же при возврате, разный у разных попыток', () => {
    expect(view(7).bank).toEqual(view(7).bank);
    const orders = new Set(
      [1, 2, 3, 4, 5].map((s) =>
        view(s)
          .bank.map((t) => t.text)
          .join()
      )
    );
    expect(orders.size).toBeGreaterThan(1);
  });

  it('без лишних — hasExtra: false; обычное упражнение — без полей банка', () => {
    expect(studentView(bankDoc([]).variants[0], 1).exercises[0].hasExtra).toBe(false);
    const plain = studentView(
      parseMarkup(SHEET).exercises.length && { id: 'A', exercises: parseMarkup(SHEET).exercises },
      1
    );
    expect(plain.exercises[0]).not.toHaveProperty('bank');
    expect(plain.exercises[0]).not.toHaveProperty('mode');
  });
});

describe('банк слов: проверка и итоги', () => {
  const c = () => {
    const d = bankDoc();
    // Учитель включил полбалла за опечатку — в банке оно не действует
    for (const g of listGaps(d.variants[0])) {
      if (g.gap.kind === 'write') g.gap.rules = { typoHalf: true };
    }
    return d;
  };
  const gapsOf = (d) => listGaps(d.variants[0]).map((g) => g.gap);

  it('похожая плитка (gelernd вместо gelernt) — ошибка, а не полбалла; вне банка — полбалла', () => {
    const [, gelernt] = gapsOf(c());
    expect(checkGap(gelernt, 'gelernd', 'de', { bank: true }).verdict).toBe('wrong');
    expect(checkGap(gelernt, 'gelernd', 'de').verdict).toBe('half');
    expect(checkGap(gelernt, 'gelernt', 'de', { bank: true }).verdict).toBe('correct');
  });

  it('scoreAnswers: банк считается без полбалла', () => {
    const d = c();
    const [hast, gelernt] = gapsOf(d);
    const res = scoreAnswers(d.variants[0], { [hast.gap]: 'habt', [gelernt.gap]: 'gelernt' }, 'de');
    expect(res.gaps[hast.gap].verdict).toBe('wrong');
    expect(res.points).toBe(1);
    expect(res.maxPoints).toBe(8);
  });

  it('«где ошибаются» и «засчитать всем» знают про банк', () => {
    const d = c();
    const [hast] = gapsOf(d);
    const attempt = {
      id: 'a1',
      user_id: 'u1',
      variant_id: 'A',
      submitted_at: '2026-12-16T10:00:00Z',
      answers: { [hast.gap]: 'habt' },
    };
    const row = gapStats(d, [attempt]).find((g) => g.gapId === hast.gap);
    expect(row).toMatchObject({ wrong: 1, half: 0, topWrong: { text: 'habt', count: 1 } });

    expect(findGap(d, hast.gap).bank).toBe(true);
    const plan = planAccept(d, hast.gap, 'habt', [attempt]);
    expect(plan.error).toBeUndefined();
    expect(plan.changes).toHaveLength(1);
  });
});
