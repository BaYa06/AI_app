import { describe, expect, it } from '@jest/globals';
import { emptyContent, isGap, parseMarkup, validate, type Content, type Item } from '../model';
import {
  addExercise,
  addVariant,
  errorIndex,
  insertItems,
  itemToLine,
  linesToItems,
  locateGap,
  moveItem,
  removeGap,
  removeVariant,
  setGapKind,
  updateGap,
  updateItemHint,
  wrapSelection,
} from '../editorLogic';

function doc(markup: string): Content {
  const c = emptyContent('de');
  c.variants[0].exercises = parseMarkup(markup).exercises;
  return c;
}

const SAMPLE = `# Perfekt
1. Du [hast] zwei Jahre Englisch [gelernt]. (lernen)
2. Ich habe das Buch {gelesen|gelest|lesen}.`;

describe('editor logic (Tests 10)', () => {
  it('строка разметки туда и обратно', () => {
    const c = doc(SAMPLE);
    const [a, b] = c.variants[0].exercises[0].items;
    expect(itemToLine(a)).toBe('Du [hast] zwei Jahre Englisch [gelernt]. (lernen)');
    expect(itemToLine(b)).toBe('Ich habe das Buch {gelesen|gelest|lesen}.');
  });

  it('правка предложения сохраняет id и правила пропусков', () => {
    const c = doc(SAMPLE);
    const item = c.variants[0].exercises[0].items[0];
    const g1 = item.parts.find(isGap)!;
    const withRules = updateGap(c, g1.gap, (g) => ({ ...g, rules: { caseSensitive: true } }));
    const old = withRules.variants[0].exercises[0].items[0];
    const out = linesToItems('Du [hast/hattest] drei Jahre [gelernt]. (lernen)', withRules, old);
    expect(out.errors).toEqual([]);
    expect(out.items).toHaveLength(1);
    expect(out.items[0].id).toBe(old.id);
    const gaps = out.items[0].parts.filter(isGap);
    expect(gaps[0].gap).toBe(g1.gap);
    expect(gaps[0]).toMatchObject({ answers: ['hast', 'hattest'], rules: { caseSensitive: true } });
    expect(out.items[0].hint).toBe('lernen');
  });

  it('новые пропуски получают свободные id; несколько строк — несколько предложений', () => {
    const c = doc(SAMPLE);
    const out = linesToItems('Er [hat] gespielt.\nWir [haben] gelacht.', c);
    expect(out.items).toHaveLength(2);
    const ids = out.items.flatMap((x: Item) => x.parts.filter(isGap).map((g) => g.gap));
    expect(new Set(ids).size).toBe(2);
    const next = insertItems(c, 'A', c.variants[0].exercises[0].id, out.items);
    expect(validate(next)).toEqual([]);
  });

  it('выбор с одним вариантом — пустой второй вариант, а не ошибка разметки', () => {
    const out = linesToItems('Ich habe {gelesen}.', emptyContent('de'));
    expect(out.errors).toEqual([]);
    expect(out.items[0].parts[1]).toMatchObject({ kind: 'choice', options: ['gelesen', ''] });
    const out2 = linesToItems('Ich habe {gelesen|}.', emptyContent('de'));
    expect(out2.items[0].parts[1]).toMatchObject({ options: ['gelesen', ''] });
  });

  it('ошибки разметки возвращаются', () => {
    const out = linesToItems('Du [hast zwei', emptyContent('de'));
    expect(out.items).toHaveLength(0);
    expect(out.errors[0].code).toBe('unclosed');
  });

  it('выделение → пропуск', () => {
    const t = 'Du hast zwei Jahre';
    expect(wrapSelection(t, 3, 7, 'write')).toEqual({ text: 'Du [hast] zwei Jahre', cursor: 9 });
    // курсор в слове — берём слово целиком; пробел по краю остаётся снаружи
    expect(wrapSelection(t, 4, 4, 'write')?.text).toBe('Du [hast] zwei Jahre');
    expect(wrapSelection(t, 2, 8, 'choice')).toEqual({ text: 'Du {hast|} zwei Jahre', cursor: 9 });
    expect(wrapSelection('Ein [hat] x', 5, 6, 'write')).toBeNull();
    expect(wrapSelection('   ', 1, 1, 'write')).toBeNull();
  });

  it('смена вида пропуска и удаление пропуска', () => {
    const c = doc(SAMPLE);
    const g = c.variants[0].exercises[0].items[0].parts.find(isGap)!;
    expect(setGapKind(g, 'choice')).toMatchObject({
      kind: 'choice',
      options: ['hast', ''],
      correct: 0,
    });
    const back = setGapKind(setGapKind(g, 'choice'), 'write');
    expect(back).toMatchObject({ kind: 'write', answers: ['hast'] });
    const removed = removeGap(c, g.gap);
    expect(itemToLine(removed.variants[0].exercises[0].items[0])).toBe(
      'Du hast zwei Jahre Englisch [gelernt]. (lernen)'
    );
    expect(locateGap(removed, g.gap)).toBeNull();
  });

  it('подсказка, порядок, упражнение, варианты', () => {
    const c = doc(SAMPLE);
    const ex = c.variants[0].exercises[0];
    const g = ex.items[0].parts.find(isGap)!;
    expect(updateItemHint(c, g.gap, '').variants[0].exercises[0].items[0].hint).toBeUndefined();
    expect(updateItemHint(c, g.gap, 'x').variants[0].exercises[0].items[0].hint).toBe('x');
    const moved = moveItem(c, 'A', ex.id, ex.items[1].id, -1);
    expect(moved.variants[0].exercises[0].items[0].id).toBe(ex.items[1].id);
    expect(moveItem(c, 'A', ex.id, ex.items[0].id, -1)).toEqual(c);
    const added = addExercise(c, 'A');
    expect(added.content.variants[0].exercises[1]).toMatchObject({
      title: 'Упражнение 2',
      items: [],
    });
    const withB = addVariant(c, 'A')!;
    expect(withB.variantId).toBe('B');
    expect(validate(withB.content)).toEqual([]);
    expect(removeVariant(withB.content, 'B').variants).toHaveLength(1);
    expect(removeVariant(c, 'A').variants).toHaveLength(1);
  });

  it('индекс ошибок', () => {
    const c = doc(SAMPLE);
    const g = c.variants[0].exercises[0].items[1].parts.find(isGap)!;
    const broken = updateGap(c, g.gap, (x) => ({ ...x, options: ['a', 'a'] }) as typeof x);
    const idx = errorIndex(validate(broken));
    expect(idx.gaps.has(g.gap)).toBe(true);
    expect(idx.places.get('A:1:2')?.[0]).toMatch(/повторяются/);
  });
});
