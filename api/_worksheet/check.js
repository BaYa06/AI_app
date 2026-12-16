/**
 * Проверка ответов теста с пропусками (plan/new/test_builder.md, Tests 3). Проверяет код, не ИИ.
 *
 * Вердикты пропуска: correct (1 балл) | half (0.5, опечатка при включённом typoHalf) | wrong | none.
 * «Пишет сам» — правила пропуска (model.gapRules):
 *   - всегда: пробелы по краям и двойные, точка / ! / ? в конце, ’ → ', неразрывный пробел;
 *   - caseSensitive: false (по умолчанию) — регистр не важен;
 *   - umlaut (только немецкий, по умолчанию вкл.): ä/ö/ü можно писать как ae/oe/ue, ß как ss;
 *   - typoHalf (по умолчанию выкл.): одна буква отличается у ответа от MIN_TYPO_LEN букв — полбалла.
 *   Верны все answers и accepted (учитель «засчитал всем»).
 * «Собери предложение» (Tests 30, решение 20): ответ { w: [слова], done }. Совпал целиком с верным
 *   порядком, с acceptOrders или с accepted («засчитано всем») — 1 балл; иначе доля слов на своих
 *   местах по ближайшему верному порядку, до десятых (4 из 6 → 0.7, вердикт partial); strict
 *   упражнения — без частичного балла. Черновик (done: false) проверяется так же.
 * Банк слов (Tests 29): «пишет» в упражнении-банке проверяется так же, но без полбалла за опечатку.
 * «Выбор» — ответ ученика = исходный номер варианта (model.studentView): верен correct или номер
 *   из accepted.
 */

import { MIN_TYPO_LEN, levenshtein } from '../_exam/check.js';
import { gapRules, listGaps, listOrderItems, tileKey } from './model.js';

export const POINTS = { correct: 1, half: 0.5, wrong: 0, none: 0 };

/** Чистка ответа: всё, кроме регистра и умлаутов (они — правила пропуска) */
export function clean(text, caseSensitive = false) {
  const s = String(text ?? '')
    .replace(/[’‘`ʼ]/g, "'")
    .replace(/ /g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?]+$/, '')
    .trim();
  return caseSensitive ? s : s.toLowerCase();
}

/** ä → ae, ö → oe, ü → ue, ß → ss (и заглавные) — сравнение «по-немецки без раскладки» */
export function foldUmlauts(text) {
  return String(text)
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/Ä/g, 'Ae')
    .replace(/Ö/g, 'Oe')
    .replace(/Ü/g, 'Ue')
    .replace(/ß/g, 'ss')
    .replace(/ẞ/g, 'SS');
}

function isEmpty(response) {
  return response === null || response === undefined || String(response).trim() === '';
}

function checkWrite(gap, response, lang, bank) {
  const rules = gapRules(gap, lang);
  if (bank) rules.typoHalf = false;
  const prep = (t) => {
    const c = clean(t, rules.caseSensitive);
    return rules.umlaut ? foldUmlauts(c) : c;
  };
  const given = prep(response);
  if (!given) return { verdict: 'none', accepted: false };

  const answers = (gap.answers || []).map(prep).filter(Boolean);
  const accepted = (gap.accepted || []).map(prep).filter(Boolean);
  if (answers.includes(given)) return { verdict: 'correct', accepted: false };
  if (accepted.includes(given)) return { verdict: 'correct', accepted: true };

  if (rules.typoHalf && given.length >= MIN_TYPO_LEN) {
    if ([...answers, ...accepted].some((a) => levenshtein(given, a, 1) === 1)) {
      return { verdict: 'half', accepted: false };
    }
  }
  return { verdict: 'wrong', accepted: false };
}

function checkChoice(gap, response) {
  const index = Number(response);
  if (!Number.isInteger(index)) return { verdict: 'wrong', accepted: false };
  if (index === gap.correct) return { verdict: 'correct', accepted: false };
  if ((gap.accepted || []).map(Number).includes(index)) {
    return { verdict: 'correct', accepted: true };
  }
  return { verdict: 'wrong', accepted: false };
}

/**
 * Проверка одного пропуска.
 * @param gap — пропуск из документа (с ответами)
 * @param response — текст («пишет») или исходный номер варианта («выбор»); пусто — нет ответа
 * @param lang — язык теста ('en' | 'de')
 * @param opts.bank — пропуск в упражнении-банке (listGaps: bank): без полбалла за опечатку
 * @returns { verdict, accepted, points }
 */
export function checkGap(gap, response, lang, opts = {}) {
  const res = isEmpty(response)
    ? { verdict: 'none', accepted: false }
    : gap.kind === 'choice'
      ? checkChoice(gap, response)
      : checkWrite(gap, response, lang, !!opts.bank);
  return { ...res, points: POINTS[res.verdict] };
}

/** Слова ответа ученика на сборку или null, если ответа нет */
export function orderWordsOf(value) {
  const w = value && typeof value === 'object' && Array.isArray(value.w) ? value.w : null;
  return w && w.length ? w.map(String) : null;
}

/** Тот же порядок плиток; большая буква не в счёт (Tests 37.1: «Heute» в середине = «heute») */
const sameOrder = (a, b) =>
  a.length === b.length && a.every((x, i) => tileKey(x) === tileKey(b[i]));

/**
 * Проверка предложения «Собери предложение».
 * @param item — предложение документа (words, acceptOrders?, accepted?)
 * @param value — ответ ученика { w, done }
 * @param opts.strict — «всё или ничего» (настройка упражнения)
 * @returns { verdict: correct|partial|wrong|none, accepted, points, right, total, order }
 *   right из total — слова на своих местах; order — верный порядок, с которым сравнивали
 */
export function checkOrder(item, value, opts = {}) {
  const words = (item?.words || []).map(String);
  const given = orderWordsOf(value);
  if (!given) {
    return {
      verdict: 'none',
      accepted: false,
      points: 0,
      right: 0,
      total: words.length,
      order: words,
    };
  }
  const own = [words, ...(item.acceptOrders || []).map((o) => o.map(String))];
  const late = (item.accepted || []).map((o) => o.map(String));
  const exact = own.find((o) => sameOrder(o, given));
  if (exact) {
    return {
      verdict: 'correct',
      accepted: false,
      points: 1,
      right: exact.length,
      total: exact.length,
      order: exact,
    };
  }
  const lateHit = late.find((o) => sameOrder(o, given));
  if (lateHit) {
    return {
      verdict: 'correct',
      accepted: true,
      points: 1,
      right: lateHit.length,
      total: lateHit.length,
      order: lateHit,
    };
  }
  // Ближайший верный порядок — где больше слов стоит на своём месте
  let best = { order: words, right: -1 };
  for (const o of own) {
    const right = o.reduce((n, x, i) => n + (tileKey(given[i]) === tileKey(x) ? 1 : 0), 0);
    if (right > best.right) best = { order: o, right };
  }
  const total = best.order.length;
  const share = opts.strict || !total ? 0 : Math.round((10 * best.right) / total) / 10;
  return {
    verdict: share > 0 ? 'partial' : 'wrong',
    accepted: false,
    points: share,
    right: best.right,
    total,
    order: best.order,
  };
}

/**
 * Баллы попытки по одному варианту.
 * @param variant — вариант документа (с ответами)
 * @param answers — { gapId: ответ }; чужие gapId игнорируются
 * @param lang — язык теста
 * @returns { points, maxPoints, score (0–100), gaps: { gapId | itemId: { verdict, accepted, points } } }
 *   (у сборки ещё right, total, order — checkOrder)
 */
export function scoreAnswers(variant, answers, lang) {
  const given = answers && typeof answers === 'object' ? answers : {};
  const gaps = {};
  let points = 0;
  const all = listGaps(variant);
  for (const { gap, bank } of all) {
    const res = checkGap(gap, given[gap.gap], lang, { bank });
    gaps[gap.gap] = res;
    points += res.points;
  }
  // «Собери предложение» (Tests 30): ключ ответа — id предложения, 1 балл за предложение
  const orders = listOrderItems(variant);
  for (const { item, ex } of orders) {
    const res = checkOrder(item, given[item.id], { strict: !!ex.strict });
    gaps[item.id] = res;
    points += res.points;
  }
  points = Math.round(points * 10) / 10;
  const maxPoints = all.length + orders.length;
  return {
    points,
    maxPoints,
    score: maxPoints ? Math.round((100 * points) / maxPoints) : 0,
    gaps,
  };
}
