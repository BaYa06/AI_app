import { describe, expect, it } from '@jest/globals';
import { parseMarkup, partsOf, type ChoiceGap, type Exercise, type WriteGap } from '../model';
import {
  buildExercises,
  currentAnswer,
  defaultSource,
  extractErrorText,
  openCount,
  reasonText,
  reviewList,
  type ExtractGap,
  type ExtractResult,
} from '../photoLogic';

function sheet(): ExtractResult {
  const { exercises } = parseMarkup(
    ['# Übung 1', 'Du [hast] Englisch [gelernt]. (lernen)', 'Wir {haben|sind} gegessen.'].join('\n')
  );
  const ids = exercises[0].items.flatMap((i) => partsOf(i)).filter((p) => typeof p !== 'string');
  const g = (n: number, extra: Partial<ExtractGap>): ExtractGap => ({
    gap: (ids[n - 1] as WriteGap).gap,
    number: n,
    kind: n === 3 ? 'choice' : 'write',
    sheet: '',
    ai: '',
    state: 'clear',
    sure: true,
    reason: null,
    sentence: '',
    ...extra,
  });
  return {
    title: 'Perfekt',
    exercises,
    gaps: [
      g(1, { sheet: 'hast', ai: 'hast' }),
      g(2, { sheet: 'gelernd', ai: 'gelernt', reason: 'differs' }),
      g(3, { sheet: 'sind', ai: 'haben', reason: 'differs' }),
    ],
    errors: [],
    sheetAnswers: 3,
  };
}

const gapsOf = (ex: Exercise[]) =>
  ex[0].items.flatMap((i) => partsOf(i)).filter((p) => typeof p !== 'string') as (
    | WriteGap
    | ChoiceGap
  )[];

describe('buildExercises', () => {
  it('ИИ подставит — как распознано', () => {
    const r = sheet();
    const [a, b, c] = gapsOf(buildExercises(r, 'ai', {}));
    expect((a as WriteGap).answers).toEqual(['hast']);
    expect((b as WriteGap).answers).toEqual(['gelernt']);
    expect((c as ChoiceGap).correct).toBe(0);
  });

  it('с листа — ответы с листа, у выбора отмеченный вариант', () => {
    const [, b, c] = gapsOf(buildExercises(sheet(), 'sheet', {}));
    expect((b as WriteGap).answers).toEqual(['gelernd']);
    expect((c as ChoiceGap).correct).toBe(1);
  });

  it('с листа, но неразборчиво — остаётся ответ ИИ', () => {
    const r = sheet();
    r.gaps[1] = { ...r.gaps[1], state: 'illegible', reason: 'illegible' };
    expect((gapsOf(buildExercises(r, 'sheet', {}))[1] as WriteGap).answers).toEqual(['gelernt']);
  });

  it('впишу сам — «пишет» пустые, выбор не трогаем', () => {
    const [a, , c] = gapsOf(buildExercises(sheet(), 'self', {}));
    expect((a as WriteGap).answers).toEqual([]);
    expect((c as ChoiceGap).correct).toBe(0);
  });

  it('решения учителя поверх источника; «a / b» — несколько верных', () => {
    const r = sheet();
    const d = {
      [r.gaps[1].gap]: { answer: 'gelernt / gelernet' },
      [r.gaps[2].gap]: { correct: 1 },
    };
    const [, b, c] = gapsOf(buildExercises(r, 'sheet', d));
    expect((b as WriteGap).answers).toEqual(['gelernt', 'gelernet']);
    expect((c as ChoiceGap).correct).toBe(1);
  });

  it('исходный результат не меняется', () => {
    const r = sheet();
    buildExercises(r, 'self', {});
    expect((gapsOf(r.exercises)[0] as WriteGap).answers).toEqual(['hast']);
  });
});

describe('проверка мест', () => {
  it('список и сколько осталось; «впишу сам» — без списка', () => {
    const r = sheet();
    expect(reviewList(r, 'ai').map((g) => g.number)).toEqual([2, 3]);
    expect(openCount(r, 'ai', { [r.gaps[1].gap]: { answer: 'x' } })).toBe(1);
    expect(reviewList(r, 'self')).toEqual([]);
  });

  it('источник по умолчанию: лист пустой — ИИ', () => {
    expect(defaultSource(sheet())).toBe('sheet');
    expect(defaultSource({ ...sheet(), sheetAnswers: 0 })).toBe('ai');
  });

  it('тексты причин и текущий ответ', () => {
    const r = sheet();
    expect(reasonText(r.gaps[1])).toBe('На листе «gelernd», ИИ считает «gelernt»');
    expect(reasonText({ ...r.gaps[1], reason: 'illegible' })).toBe('Не разобрать почерк');
    const ex = buildExercises(r, 'ai', {});
    expect(currentAnswer(ex, r.gaps[2].gap)).toBe('haben');
    expect(currentAnswer(buildExercises(r, 'self', {}), r.gaps[0].gap)).toBe('');
  });

  it('ошибки распознавания по-человечески', () => {
    expect(extractErrorText('daily_limit', 429)).toContain('закончились');
    expect(extractErrorText('ai_busy', 429)).toContain('перегружен');
    expect(extractErrorText(undefined, 504)).toContain('не успел');
    expect(extractErrorText(undefined, 0)).toBe('Нет связи. Проверь интернет.');
  });
});
