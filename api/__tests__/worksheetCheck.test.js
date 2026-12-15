/**
 * Проверка ответов теста с пропусками (plan/new/test_builder.md, Tests 3).
 * Чистые функции: сеть и база не нужны.
 */
import { describe, expect, it } from '@jest/globals';

import { checkGap, clean, foldUmlauts, scoreAnswers } from '../_worksheet/check.js';
import { listGaps, parseMarkup } from '../_worksheet/model.js';

const write = (answers, rules, extra = {}) => ({
  gap: 'g1',
  kind: 'write',
  answers,
  rules,
  ...extra,
});
const choice = (extra = {}) => ({
  gap: 'g2',
  kind: 'choice',
  options: ['gelesen', 'gelest', 'gelesst', 'lesen'],
  correct: 0,
  ...extra,
});
const verdict = (gap, response, lang = 'de') => checkGap(gap, response, lang).verdict;

describe('clean и foldUmlauts', () => {
  it('пробелы, точка в конце, апострофы, неразрывный пробел', () => {
    expect(clean('  Hast  du. ')).toBe('hast du');
    expect(clean('don’t!')).toBe("don't");
    expect(clean('Gehört', true)).toBe('Gehört');
  });

  it('умлауты и ß', () => {
    expect(foldUmlauts('gehört Mädchen Übung Straße')).toBe('gehoert Maedchen Uebung Strasse');
  });
});

describe('пишет сам', () => {
  it('верно, несколько верных, нет ответа', () => {
    expect(verdict(write(['hat', 'hatte']), 'hatte')).toBe('correct');
    expect(verdict(write(['hat']), 'hast')).toBe('wrong');
    expect(verdict(write(['hat']), '   ')).toBe('none');
    expect(verdict(write(['hat']), null)).toBe('none');
  });

  it('регистр не важен по умолчанию, важен по правилу', () => {
    expect(verdict(write(['gehört']), 'Gehört')).toBe('correct');
    expect(verdict(write(['Habt'], { caseSensitive: true }), 'habt')).toBe('wrong');
    expect(verdict(write(['Habt'], { caseSensitive: true }), 'Habt')).toBe('correct');
  });

  it('немецкий: oe вместо ö и ss вместо ß засчитываются, если правило не выключено', () => {
    expect(verdict(write(['gehört']), 'gehoert')).toBe('correct');
    expect(verdict(write(['geheißen']), 'geheissen')).toBe('correct');
    expect(verdict(write(['gehört'], { umlaut: false }), 'gehoert')).toBe('wrong');
  });

  it('с учётом регистра Ö = Oe', () => {
    expect(verdict(write(['Österreich'], { caseSensitive: true }), 'Oesterreich')).toBe('correct');
    expect(verdict(write(['Österreich'], { caseSensitive: true }), 'oesterreich')).toBe('wrong');
  });

  it('английский: умлауты не складываются, апострофы — да', () => {
    expect(verdict(write(['naïve']), 'naive', 'en')).toBe('wrong');
    expect(verdict(write(["doesn't"]), 'doesn’t', 'en')).toBe('correct');
  });

  it('полбалла за опечатку — только если включено и слово от 5 букв', () => {
    expect(checkGap(write(['gelernt']), 'gelerntt', 'de')).toMatchObject({
      verdict: 'wrong',
      points: 0,
    });
    const half = write(['gelernt'], { typoHalf: true });
    expect(checkGap(half, 'gelerntt', 'de')).toMatchObject({ verdict: 'half', points: 0.5 });
    expect(verdict(half, 'gelrnt')).toBe('half');
    expect(verdict(half, 'glrnt')).toBe('wrong'); // две буквы
    expect(verdict(write(['hast'], { typoHalf: true }), 'hats')).toBe('wrong'); // короче 5
  });

  it('опечатка считается после умлаутов: gehoet ≈ gehört', () => {
    expect(verdict(write(['gehört'], { typoHalf: true }), 'gehoet')).toBe('half');
  });

  it('ответ, который учитель засчитал всем', () => {
    const gap = write(['fotografiert'], undefined, { accepted: ['photographiert'] });
    expect(checkGap(gap, 'Photographiert', 'de')).toEqual({
      verdict: 'correct',
      accepted: true,
      points: 1,
    });
    expect(checkGap(gap, 'fotografiert', 'de')).toEqual({
      verdict: 'correct',
      accepted: false,
      points: 1,
    });
  });
});

describe('выбор', () => {
  it('ответ — исходный номер варианта (число или строка)', () => {
    expect(verdict(choice(), 0)).toBe('correct');
    expect(verdict(choice(), '0')).toBe('correct');
    expect(verdict(choice(), 2)).toBe('wrong');
    expect(verdict(choice(), 'gelesen')).toBe('wrong'); // текст вместо номера не засчитываем
    expect(verdict(choice(), 1.5)).toBe('wrong');
    expect(verdict(choice(), null)).toBe('none');
  });

  it('засчитанный всем вариант', () => {
    expect(checkGap(choice({ accepted: [3] }), 3, 'de')).toEqual({
      verdict: 'correct',
      accepted: true,
      points: 1,
    });
  });

  it('полбалла у выбора не бывает', () => {
    expect(verdict(choice({ rules: { typoHalf: true } }), 1)).toBe('wrong');
  });
});

describe('scoreAnswers', () => {
  const { exercises } = parseMarkup(`
# Perfekt
Du [hast] zwei Jahre Englisch [gelernt]. (lernen)
Wir [haben] gestern viel Musik [gehört]. (hören)
Die Schüler [haben] den Text {gelesen|gelest|lesen}. (lesen)
`);
  const variant = { id: 'A', exercises };
  const ids = listGaps(variant).map((g) => g.gap.gap);

  it('пустая попытка — 0 из 6', () => {
    expect(scoreAnswers(variant, {}, 'de')).toMatchObject({ points: 0, maxPoints: 6, score: 0 });
    expect(scoreAnswers(variant, null, 'de').maxPoints).toBe(6);
  });

  it('считает баллы, полбаллы и проценты; чужие id не влияют', () => {
    const gaps = listGaps(variant).map((g) => g.gap);
    gaps[1].rules = { typoHalf: true };
    const answers = {
      [ids[0]]: 'hast',
      [ids[1]]: 'gelerntt', // полбалла
      [ids[2]]: 'Haben',
      [ids[3]]: 'gehoert',
      // ids[4] — без ответа
      [ids[5]]: 1, // неверный вариант
      g999: 'чужой',
    };
    const res = scoreAnswers(variant, answers, 'de');
    expect(res.points).toBe(3.5);
    expect(res.maxPoints).toBe(6);
    expect(res.score).toBe(58);
    expect(res.gaps[ids[1]].verdict).toBe('half');
    expect(res.gaps[ids[4]].verdict).toBe('none');
    expect(res.gaps[ids[5]].verdict).toBe('wrong');
    expect(Object.keys(res.gaps)).toEqual(ids);
  });

  it('всё верно — 100', () => {
    const answers = Object.fromEntries(
      listGaps(variant).map(({ gap }) => [
        gap.gap,
        gap.kind === 'choice' ? gap.correct : gap.answers[0],
      ])
    );
    expect(scoreAnswers(variant, answers, 'de')).toMatchObject({ points: 6, score: 100 });
  });
});
