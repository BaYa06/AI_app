/**
 * Редактор: тип упражнения, банк слов и «Собери предложение» (plan/new/test_builder.md, Tests 32).
 */
import { describe, expect, it } from '@jest/globals';
import { parseMarkup, type Content, type Exercise, type OrderItem } from '../model';
import {
  bankAiInput,
  exerciseType,
  linesToItems,
  mergeBankWords,
  mergeOrderWords,
  orderAiInput,
  orderDraft,
  orderErrors,
  orderFromDraft,
  setBankDistractors,
  setExerciseType,
  typeBlocked,
} from '../editorLogic';

const doc = (text: string): Content => ({
  v: 1,
  lang: 'de',
  variants: [{ id: 'A', exercises: parseMarkup(text).exercises }],
});
const ex0 = (c: Content): Exercise => c.variants[0].exercises[0];
const GAPS = '# Perfekt\nDu [hast] Englisch [gelernt].\nIch {habe|bin} gegessen.';
const ORDER = '# Собери\nЯ дома. = Ich bin zu Hause.';

describe('тип упражнения', () => {
  it('четыре типа из mode и defaultKind', () => {
    const c = doc(GAPS);
    expect(exerciseType(ex0(c))).toBe('write');
    expect(exerciseType(ex0(setExerciseType(c, 'A', ex0(c).id, 'choice')))).toBe('choice');
    const bank = setExerciseType(c, 'A', ex0(c).id, 'bank');
    expect(ex0(bank)).toMatchObject({
      mode: 'bank',
      defaultKind: 'write',
      bank: { distractors: [] },
    });
    expect(exerciseType(ex0(doc(ORDER)))).toBe('order');
  });

  it('банк → другой тип убирает банк; лишние слова живут, пока это банк', () => {
    const c = doc(`${GAPS}\n+ habt`);
    const id = ex0(c).id;
    const write = ex0(setExerciseType(c, 'A', id, 'write'));
    expect(write.mode).toBeUndefined();
    expect(write.bank).toBeUndefined();
    expect(ex0(setExerciseType(c, 'A', id, 'bank')).bank).toEqual({ distractors: ['habt'] });
  });

  it('пропуски ↔ сборка — только в пустом упражнении', () => {
    const c = doc(GAPS);
    expect(typeBlocked(ex0(c), 'order')).toMatch(/удали предложения с пропусками/);
    expect(setExerciseType(c, 'A', ex0(c).id, 'order')).toEqual(c);
    expect(typeBlocked(ex0(doc(ORDER)), 'bank')).toMatch(/для сборки/);
    const empty = { ...ex0(c), items: [] };
    expect(typeBlocked(empty, 'order')).toBeNull();
    const o = doc(ORDER);
    const toWrite = ex0(setExerciseType(o, 'A', ex0(o).id, 'order'));
    expect(toWrite).toEqual(ex0(o));
  });

  it('из сборки уходят «всё или ничего» и «скрыть перевод»', () => {
    const o = doc(ORDER);
    o.variants[0].exercises[0] = { ...ex0(o), items: [], strict: true, hideTranslation: true };
    const next = ex0(setExerciseType(o, 'A', ex0(o).id, 'write'));
    expect(next).not.toHaveProperty('strict');
    expect(next).not.toHaveProperty('hideTranslation');
    expect(next.mode).toBeUndefined();
  });
});

describe('банк слов', () => {
  it('лишние слова: без пустых и повторов, не больше 6', () => {
    const c = doc(GAPS);
    const next = setBankDistractors(c, 'A', ex0(c).id, [
      ' habt ',
      '',
      'habt',
      'a',
      'b',
      'c',
      'd',
      'e',
      'f',
    ]);
    expect(ex0(next).bank?.distractors).toEqual(['habt', 'a', 'b', 'c', 'd', 'e']);
    expect(mergeBankWords(['a', 'b', 'c', 'd', 'e'], ['b', 'x', 'y'])).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
      'x',
    ]);
  });

  it('для ИИ: предложения с ответами и слова «пишет»', () => {
    expect(bankAiInput(ex0(doc(GAPS)))).toEqual({
      sentences: ['Du [hast] Englisch [gelernt].', 'Ich [habe] gegessen.'],
      answers: ['hast', 'gelernt'],
    });
  });
});

describe('«Собери предложение»: форма', () => {
  const item: OrderItem = {
    id: 'i5',
    kind: 'order',
    prompt: 'Вчера я позвонил друзьям.',
    words: ['Ich', 'habe', 'gestern', 'Freunde', 'angerufen.'],
    acceptOrders: [['Ich', 'habe', 'Freunde', 'gestern', 'angerufen.']],
    distractors: ['habt'],
    comment: 'V2',
    accepted: [['habe', 'Ich', 'gestern', 'Freunde', 'angerufen.']],
  };

  it('предложение → поля → то же предложение («засчитано всем» сохраняем)', () => {
    const d = orderDraft(item);
    expect(d).toEqual({
      prompt: 'Вчера я позвонил друзьям.',
      sentence: 'Ich habe gestern Freunde angerufen.',
      orders: 'Ich habe Freunde gestern angerufen.',
      distractors: 'habt',
      comment: 'V2',
    });
    expect(orderFromDraft(d, 'i5', item)).toEqual(item);
    expect(orderDraft(null)).toEqual({
      prompt: '',
      sentence: '',
      orders: '',
      distractors: '',
      comment: '',
    });
  });

  it('пробелы и пустые строки в полях не мешают; пустое — не пишем', () => {
    const out = orderFromDraft(
      {
        prompt: ' Я дома. ',
        sentence: ' Ich  bin zu Hause. ',
        orders: '\n \n',
        distractors: ' / ',
        comment: ' ',
      },
      'i9'
    );
    expect(out).toEqual({
      id: 'i9',
      kind: 'order',
      prompt: 'Я дома.',
      words: ['Ich', 'bin', 'zu', 'Hause.'],
    });
  });

  it('ошибки — теми же правилами, что при сохранении', () => {
    const ex = ex0(doc(ORDER));
    expect(orderErrors(item, ex, 'de')).toEqual([]);
    const bad = { ...item, prompt: '', acceptOrders: [['Ich', 'habe']], distractors: ['habe'] };
    expect(orderErrors(bad, ex, 'de')).toEqual([
      'нет перевода предложения',
      'в допустимом порядке другие слова — нужны те же самые',
      'лишнее слово «habe» уже есть в предложении',
    ]);
    expect(orderErrors({ ...item, prompt: '' }, { ...ex, hideTranslation: true }, 'de')).toEqual(
      []
    );
  });

  it('ИИ: слова предложения; лишние — в поле, до 4', () => {
    expect(orderAiInput(orderDraft(item))).toEqual({
      sentences: ['Ich habe gestern Freunde angerufen.'],
      answers: item.words,
    });
    expect(mergeOrderWords('habt / hast', ['hast', 'hatte', 'hattest', 'haben'])).toBe(
      'habt / hast / hatte / hattest'
    );
  });

  it('строка с «=» в упражнении с пропусками — понятная ошибка', () => {
    const c = doc(GAPS);
    const out = linesToItems('Перевод = Ich bin hier.', c);
    expect(out.items).toEqual([]);
    expect(out.errors[0].message).toMatch(/Собери предложение/);
  });
});
