/**
 * Редактор диалога (plan/new/test_builder.md, этап 11, Tests 48): «Диалог» вкл / выкл, строка
 * реплики с именем и перевод, строка без пропуска, предупреждение о словах и фразах в банке.
 */
import { describe, expect, it } from '@jest/globals';
import { parseMarkup, validate, type Content, type Exercise, type Item } from '../model';
import { bankMixNote, itemToLine, linesToItems, setDialog, setExerciseType } from '../editorLogic';

const doc = (text: string): Content => ({
  v: 1,
  lang: 'de',
  variants: [
    { id: 'A', exercises: parseMarkup(text, { lang: 'de', keepContext: true }).exercises },
  ],
});
const ex0 = (c: Content): Exercise => c.variants[0].exercises[0];
const item = (c: Content, i: number) => ex0(c).items[i] as Item;

const PLAIN = '# D\nKellner: Guten Abend!\nGast: Ich möchte [einen Tisch].';

describe('«Диалог» вкл / выкл', () => {
  it('включить — имена уходят в speaker; выключить — возвращаются в текст', () => {
    const c = doc(PLAIN);
    expect(ex0(c).layout).toBeUndefined(); // один раз каждый — сам не включился
    const on = setDialog(c, 'A', ex0(c).id, true);
    expect(ex0(on).layout).toBe('dialog');
    expect(item(on, 0)).toMatchObject({
      speaker: 'Kellner',
      parts: ['Guten Abend!'],
      context: true,
    });
    expect(item(on, 1).speaker).toBe('Gast');
    expect(validate(on)).toEqual([]);

    const shown = { ...on };
    shown.variants[0].exercises[0] = { ...ex0(on), showTranslation: true };
    const off = setDialog(shown, 'A', ex0(on).id, false);
    expect(ex0(off).layout).toBeUndefined();
    expect(ex0(off).showTranslation).toBeUndefined();
    expect(item(off, 0)).toMatchObject({ parts: ['Kellner: Guten Abend!'] });
    expect(item(off, 0).speaker).toBeUndefined();
    expect(item(off, 1).parts[0]).toBe('Gast: Ich möchte ');
  });

  it('«Собери» и «Верно / неверно» снимают диалог', () => {
    const empty: Content = {
      v: 1,
      lang: 'de',
      variants: [
        {
          id: 'A',
          exercises: [{ id: 'e1', title: 'T', items: [], layout: 'dialog', showTranslation: true }],
        },
      ],
    };
    const order = ex0(setExerciseType(empty, 'A', 'e1', 'order'));
    expect(order.layout).toBeUndefined();
    expect(order.showTranslation).toBeUndefined();
  });
});

describe('строка реплики', () => {
  const on = (() => {
    const c = doc(PLAIN);
    return setDialog(c, 'A', ex0(c).id, true);
  })();

  it('строка правки — с именем; перевод из своего поля', () => {
    expect(itemToLine(item(on, 1))).toBe('Gast: Ich möchte [einen Tisch].');
    const out = linesToItems('Gast: Ich möchte [zwei Tische].', on, item(on, 1), {
      dialog: true,
      translation: ' Я хочу два стола. ',
    });
    expect(out.errors).toEqual([]);
    expect(out.items[0]).toMatchObject({
      id: item(on, 1).id,
      speaker: 'Gast',
      translation: 'Я хочу два стола.',
    });
    // Поле перевода очистили — перевода нет
    const cleared = linesToItems('Gast: Ich möchte [zwei Tische].', on, out.items[0], {
      dialog: true,
      translation: '',
    });
    expect(cleared.items[0].translation).toBeUndefined();
  });

  it('строка без пропуска — строка контекста, не ошибка', () => {
    const out = linesToItems('Kellner: Bitte sehr.', on, undefined, { dialog: true });
    expect(out.errors).toEqual([]);
    expect(out.items[0]).toMatchObject({
      speaker: 'Kellner',
      parts: ['Bitte sehr.'],
      context: true,
    });
    const plain = linesToItems('Nur Text.', doc('# P\nDu [bist] hier.'));
    expect(plain.items[0]).toMatchObject({ context: true });
  });
});

describe('банк: слова и фразы', () => {
  it('предупреждение только при смеси', () => {
    const words = doc('# B\nIch [bin] hier.\n+ bist');
    expect(bankMixNote(ex0(words))).toBeNull();
    const phrases = doc('# B\nGast: [Ein Glas Wasser, bitte.]\n+ Die Rechnung, bitte');
    expect(bankMixNote(ex0(phrases))).toBeNull();
    const mix = doc('# B\nIch [bin] hier.\n+ Die Rechnung, bitte schön');
    expect(bankMixNote(ex0(mix))).toMatch(/и слова, и фразы/);
  });
});
