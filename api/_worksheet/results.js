/**
 * Итоги теста с пропусками (plan/new/test_builder.md, Tests 7). Чистые функции без базы:
 * статус попытки, когда попытка кончается сама, баллы, «где ошибаются», «засчитать всем».
 *
 * Попытка — строка worksheet_attempts: { id, user_id, variant_id, answers, started_at,
 * deadline_at, submitted_at, score, points }.
 */

import { checkGap, checkOrder, clean, orderWordsOf, scoreAnswers } from './check.js';
import {
  DIALOG_APP_LEVEL,
  dialogLine,
  findVariant,
  isGap,
  isOrder,
  isOrderItem,
  isTf,
  listUnits,
  LIMITS,
  textView,
  tileKey,
} from './model.js';
import { AWAY_GRACE_MS } from './attempt.js';
import { exitLocked } from './settings.js';

const time = (v) => (v ? new Date(v).getTime() : null);

/**
 * Сколько заполнено (пустые строки не считаются). Сборка (Tests 30) — когда ученик нажал
 * «Готово»: черновик «Собираешь…» не считается.
 */
export function filledCount(answers) {
  return Object.values(answers || {}).filter((v) => {
    if (v !== null && typeof v === 'object') {
      return v.done === true && Array.isArray(v.w) && v.w.length > 0;
    }
    return v !== null && v !== undefined && String(v).trim() !== '';
  }).length;
}

/**
 * Тест закончился из-за выхода из приложения (Tests 28): замок включён, попытка сдана, а отметка
 * ухода осталась — «вернулся» её не снимает у сданной попытки с замком.
 */
export function endedByExit(hw, attempt) {
  return !!(attempt?.submitted_at && attempt.away_at && exitLocked(hw));
}

/** not_started | writing | submitted */
export function attemptStatus(attempt) {
  if (!attempt?.id) {
    return 'not_started';
  }
  return attempt.submitted_at ? 'submitted' : 'writing';
}

/**
 * Когда несданная попытка кончается сама: раньшее из «время на тест вышло», «учитель закрыл»,
 * (на уроке) «урок кончился» и (Tests 28, exitLocked) «ушёл из приложения дольше
 * AWAY_GRACE_MS» — тогда конец = момент ухода. null — пока не кончилась (или не начата / сдана).
 * @param hw — { due_at, settings }
 * @param attempt — { id, deadline_at, submitted_at, away_at? }
 */
export function forcedEnd(hw, attempt, now = Date.now()) {
  if (!attempt?.id || attempt.submitted_at) {
    return null;
  }
  const ends = [time(attempt.deadline_at), time(hw.settings?.closedAt)];
  if (hw.settings?.mode === 'live') {
    ends.push(time(hw.due_at));
  }
  const away = time(attempt.away_at);
  if (away !== null && exitLocked(hw) && now - away >= AWAY_GRACE_MS) {
    ends.push(away);
  }
  const end = Math.min(...ends.filter((t) => t !== null));
  return Number.isFinite(end) && end <= now ? new Date(end) : null;
}

/**
 * Запись сдачи: опоздание и алмазы (решение 12). Опоздание бывает только у задания со сроком.
 * Алмазы — сдал в срок и ответил хотя бы на один пропуск.
 */
export function submissionOutcome(hw, attempt, submittedAt) {
  const late = hw.settings?.mode !== 'live' && submittedAt.getTime() > time(hw.due_at);
  return { late, reward: !late && filledCount(attempt.answers) > 0 };
}

/** Баллы попытки по снимку теста */
export function scoreAttempt(snapshot, attempt) {
  const variant = findVariant(snapshot, attempt.variant_id);
  return scoreAnswers(variant || { exercises: [] }, attempt.answers, snapshot?.lang);
}

/**
 * Предложение текстом: нужный пропуск — [ответ], остальные — «…», подсказка в скобках. Реплика
 * диалога (Tests 51) — с именем: «Gast: Ich nehme [die Suppe].»
 */
export function sentenceText(item, gapId) {
  const body = (item.parts || [])
    .map((p) => {
      if (!isGap(p)) {
        return p;
      }
      if (p.gap !== gapId) {
        return '…';
      }
      return `[${p.kind === 'choice' ? p.options[p.correct] : p.answers[0]}]`;
    })
    .join('');
  const line = item.speaker ? `${item.speaker}: ${body}` : body;
  return item.hint ? `${line} (${item.hint})` : line;
}

function wrongLabel(gap, response, bank) {
  if (gap.kind === 'choice') {
    return gap.options[Number(response)] ?? null;
  }
  // Банк (Tests 51): ответ — плитка как есть; фразу диалога в нижнем регистре читать неудобно
  if (bank) {
    return String(response ?? '').trim() || null;
  }
  return clean(response);
}

/** Проверка одной единицы (пропуск или сборка) — как в scoreAnswers */
function checkUnit(unit, response, lang) {
  return unit.kind === 'order'
    ? checkOrder(unit.order, response, { strict: !!unit.ex.strict })
    : checkGap(unit.gap, response, lang, { bank: unit.bank });
}

/** Слова сборки строкой: «Ich habe gestern …» */
const joinWords = (words) => (words || []).join(' ');

/** Верный ответ единицы для показа: сборка — основной порядок строкой */
function unitAnswer(unit) {
  return unit.kind === 'order' ? joinWords(unit.order.words) : shownAnswer(unit.gap);
}

/** Утверждение «Верно / неверно» (Tests 45): в итогах — «утверждение N», не «пропуск N» */
const tfFlag = (variant, unit) =>
  unit.kind !== 'order' && isTf(variant.exercises[unit.exercise - 1]) ? { tf: true } : {};

/** Строка единицы для учителя: пропуск — предложение с [ответом], сборка — перевод (или ответ) */
/** Картинка вопроса (Tests 71): { image: ключ } для миниатюры у учителя и в разборе; нет — {} */
function unitImage(variant, unit) {
  if (unit.kind === 'order') return {};
  const key = variant.exercises?.[unit.exercise - 1]?.items?.[unit.item - 1]?.image?.key;
  return key ? { image: key } : {};
}

function unitSentence(variant, unit) {
  if (unit.kind === 'order') {
    return String(unit.order.prompt || '') || joinWords(unit.order.words);
  }
  const ex = variant.exercises[unit.exercise - 1];
  const item = ex.items[unit.item - 1];
  // Пара сопоставления (Tests 56): «der Vogel → [птица]»
  if (ex.layout === 'match') {
    const left = (item.parts || [])
      .filter((p) => typeof p === 'string')
      .join('')
      .trim();
    return `${left} → [${shownAnswer(unit.gap)}]`;
  }
  return sentenceText(item, unit.gap.gap);
}

/** Что ещё засчитывается: у выбора — тексты вариантов; у сборки — допустимые порядки строками */
function unitAccepted(unit) {
  if (unit.kind === 'order') {
    return [...(unit.order.acceptOrders || []), ...(unit.order.accepted || [])].map(joinWords);
  }
  const { gap } = unit;
  return gap.kind === 'choice'
    ? (gap.accepted || []).map((i) => gap.options[i])
    : [...(gap.accepted || [])];
}

/** Неверный ответ для «частый неверный»: { label, value } — value уходит в planAccept */
function wrongOf(unit, response) {
  if (unit.kind === 'order') {
    const words = orderWordsOf(response);
    return words?.length ? { label: joinWords(words), value: words } : null;
  }
  const label = wrongLabel(unit.gap, response, unit.bank);
  if (!label) {
    return null;
  }
  return { label, value: unit.gap.kind === 'choice' ? Number(response) : label };
}

/**
 * «Где ошибаются чаще всего» по сданным попыткам: для каждой единицы проверки (пропуск или
 * сборка, Tests 31) — сколько верно, полбалла (у сборки — частично), неверно, без ответа; частый
 * неверный ответ (у сборки — последовательность слов); доля ошибок (всё, кроме «верно»).
 * gapId — id пропуска или предложения-сборки. topWrong.value — что передать в planAccept: текст
 * («пишет»), номер варианта («выбор») или список слов («сборка»).
 * Сортировка: больше ошибок — выше, при равенстве — по номеру.
 */
export function gapStats(snapshot, attempts) {
  const done = (attempts || []).filter((a) => a.submitted_at);
  const out = [];
  for (const variant of snapshot?.variants || []) {
    const mine = done.filter((a) => a.variant_id === variant.id);
    for (const unit of listUnits(variant)) {
      const counts = { correct: 0, half: 0, wrong: 0, none: 0 };
      const wrongs = new Map(); // текст → { count, value } (value для «Засчитать всем»)
      for (const a of mine) {
        const response = a.answers?.[unit.id];
        const { verdict } = checkUnit(unit, response, snapshot.lang);
        counts[verdict === 'partial' ? 'half' : verdict]++;
        if (verdict === 'wrong' || verdict === 'half' || verdict === 'partial') {
          const w = wrongOf(unit, response);
          if (w) {
            const seen = wrongs.get(w.label);
            wrongs.set(w.label, { count: (seen?.count || 0) + 1, value: seen?.value ?? w.value });
          }
        }
      }
      const top = [...wrongs].sort(
        (x, y) => y[1].count - x[1].count || x[0].localeCompare(y[0])
      )[0];
      const total = mine.length;
      out.push({
        gapId: unit.id,
        variant: variant.id,
        number: unit.number,
        exercise: unit.exercise,
        item: unit.item,
        kind: unit.kind,
        ...tfFlag(variant, unit),
        answer: unitAnswer(unit),
        sentence: unitSentence(variant, unit),
        ...unitImage(variant, unit),
        accepted: unitAccepted(unit),
        total,
        ...counts,
        errorPct: total ? Math.round((100 * (total - counts.correct)) / total) : 0,
        topWrong: top ? { text: top[0], count: top[1].count, value: top[1].value } : null,
      });
    }
  }
  return out.sort((a, b) => b.errorPct - a.errorPct || a.number - b.number);
}

/** Единица проверки по id во всех вариантах: { unit, variant } или null */
function findUnit(snapshot, id) {
  for (const variant of snapshot?.variants || []) {
    const unit = listUnits(variant).find((u) => u.id === id);
    if (unit) {
      return { unit, variant };
    }
  }
  return null;
}

/** Те же слова, что в предложении (с повторами), без лишних плиток */
function sameWords(a, b) {
  const sort = (x) => x.map(tileKey).sort().join('\u0000');
  return a.length === b.length && sort(a) === sort(b);
}

/**
 * «Засчитать всем» (Tests 7; сборка — Tests 31): новый снимок с ответом в accepted единицы
 * и пересчёт сданных попыток.
 * @param answer — текст («пишет»), исходный номер варианта («выбор») или список слов («сборка»:
 *   те же слова, что в предложении, в другом порядке)
 * @returns { error } или { snapshot, changes: [{ attemptId, userId, oldScore, score, points, maxPoints }] }
 *   error: gap — нет такой единицы; answer — пусто/длинно/нет такого варианта/не те слова;
 *   already — уже засчитывается.
 */
export function planAccept(snapshot, gapId, answer, attempts) {
  const next = JSON.parse(JSON.stringify(snapshot));
  const found = findUnit(next, gapId);
  if (!found) {
    return { error: 'gap' };
  }
  const { unit, variant } = found;
  let value;
  if (unit.kind === 'order') {
    value = Array.isArray(answer) ? answer.map((w) => (typeof w === 'string' ? w : '')) : null;
    if (!value || value.some((w) => !w) || !sameWords(value, unit.order.words || [])) {
      return { error: 'answer' };
    }
  } else if (unit.kind === 'choice') {
    value = Number(answer);
    if (!Number.isInteger(value) || value < 0 || value >= unit.gap.options.length) {
      return { error: 'answer' };
    }
  } else {
    value = typeof answer === 'string' ? answer.trim() : '';
    if (!value || value.length > LIMITS.answer) {
      return { error: 'answer' };
    }
  }
  const asResponse = unit.kind === 'order' ? { w: value, done: true } : value;
  if (checkUnit(unit, asResponse, next.lang).verdict === 'correct') {
    return { error: 'already' };
  }
  const target = unit.kind === 'order' ? unit.order : unit.gap;
  target.accepted = [...(target.accepted || []), value];

  const changes = [];
  for (const a of attempts || []) {
    if (!a.submitted_at || a.variant_id !== variant.id) {
      continue;
    }
    const before = scoreAttempt(snapshot, a);
    const after = scoreAttempt(next, a);
    if (after.points !== before.points) {
      changes.push({
        attemptId: a.id,
        userId: a.user_id,
        oldScore: before.score,
        score: after.score,
        points: after.points,
        maxPoints: after.maxPoints,
      });
    }
  }
  return { snapshot: next, changes };
}

/** Ответ ученика текстом: «выбор» — текст варианта; пусто — null */
export function givenText(gap, raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return null;
  }
  return gap.kind === 'choice' ? (gap.options[Number(raw)] ?? null) : String(raw);
}

/** Верный ответ для показа: «выбор» — текст верного варианта, «пишет» — первый ответ */
export const shownAnswer = (gap) =>
  gap.kind === 'choice' ? gap.options[gap.correct] : gap.answers[0];

/**
 * Разбор попытки по единицам проверки (карточка ученика у учителя, Tests 7/14; сборка — Tests 31): предложение с ответом
 * в скобках, верный ответ, ответ ученика текстом, вердикт и баллы.
 */
export function attemptReview(snapshot, attempt) {
  const variant = findVariant(snapshot, attempt.variant_id) || { exercises: [] };
  const scored = scoreAttempt(snapshot, attempt);
  const gaps = listUnits(variant).map((unit) => {
    const raw = attempt.answers?.[unit.id];
    const words = unit.kind === 'order' ? orderWordsOf(raw) : null;
    return {
      gapId: unit.id,
      number: unit.number,
      exercise: unit.exercise,
      item: unit.item,
      kind: unit.kind,
      ...tfFlag(variant, unit),
      sentence: unitSentence(variant, unit),
      ...unitImage(variant, unit),
      answer: unitAnswer(unit),
      given:
        unit.kind === 'order'
          ? words?.length
            ? joinWords(words)
            : null
          : givenText(unit.gap, raw),
      ...scored.gaps[unit.id],
    };
  });
  return { points: scored.points, maxPoints: scored.maxPoints, gaps };
}

/**
 * Разбор для телефона ученика (Tests 19): упражнения и предложения как в тесте, а в каждом
 * пропуске — его ответ, верный ответ и вердикт. Номера пропусков сквозные.
 */
export function studentReview(snapshot, attempt, opts = {}) {
  const v = Number(opts.v ?? DIALOG_APP_LEVEL);
  const variant = findVariant(snapshot, attempt.variant_id) || { exercises: [] };
  const scored = scoreAttempt(snapshot, attempt);
  let number = 0;
  return {
    points: scored.points,
    maxPoints: scored.maxPoints,
    exercises: variant.exercises.map((ex) => ({
      id: ex.id,
      title: ex.title,
      instruction: ex.instruction || '',
      ...(isOrder(ex) ? { mode: 'order' } : isTf(ex) ? { mode: 'tf' } : {}),
      ...(ex.layout && v >= DIALOG_APP_LEVEL ? { layout: ex.layout } : {}),
      ...(ex.imageLayout ? { imageLayout: ex.imageLayout } : {}),
      // Текст аудио (Tests 58) — после сдачи и только если учитель показывает
      ...(ex.audio?.showScript && ex.audio.script ? { audioScript: ex.audio.script } : {}),
      // Текст для чтения (Tests 73) — в разборе всегда
      ...(ex.text ? { text: textView(ex.text) } : {}),
      items: ex.items.map((item) =>
        isOrderItem(item)
          ? orderReview(item, ex, attempt, scored, ++number)
          : dialogLine(
              item,
              ex,
              v,
              item.parts.map((p) => {
                if (!isGap(p)) {
                  return p;
                }
                number++;
                const res = scored.gaps[p.gap] || { verdict: 'none', points: 0, accepted: false };
                return {
                  gap: p.gap,
                  number,
                  given: givenText(p, attempt.answers?.[p.gap]),
                  answer: shownAnswer(p),
                  verdict: res.verdict,
                  points: res.points,
                };
              })
            )
      ),
    })),
  };
}

/**
 * Разбор предложения-сборки (Tests 30): слова ученика с отметкой «на месте», верный порядок
 * (тот, с которым сравнивали), комментарий учителя. number — сквозной с пропусками (Tests 35).
 */
function orderReview(item, ex, attempt, scored, number) {
  const res = scored.gaps[item.id] || checkOrder(item, null);
  const given = orderWordsOf(attempt.answers?.[item.id]) || [];
  return {
    id: item.id,
    kind: 'order',
    number,
    ...(ex.hideTranslation ? {} : { prompt: String(item.prompt ?? '') }),
    given: given.map((text, i) => ({ text, ok: tileKey(res.order[i]) === tileKey(text) })),
    answer: res.order,
    verdict: res.verdict,
    points: res.points,
    ...(item.comment ? { comment: item.comment } : {}),
  };
}

/** Сколько сданных работ нужно группе, чтобы её доля ошибок что-то значила */
export const COMPARE_MIN_DONE = 3;
/** «Трудно»: ошибаются в этой доле работ и чаще; «легко» — не чаще этой доли */
export const COMPARE_HARD_PCT = 50;
export const COMPARE_EASY_PCT = 25;

/**
 * «Сравнить группы» (Tests 27): один тест, разные группы.
 * @param issues — [{ homeworkId, courseId, courseTitle, mode, status, dueAt, issuedAt,
 *   totals: { assigned, submitted, avgScore }, gaps: gapStats(...) }], свежие первыми
 * @returns { groups, gaps } — gaps: по пропуску доля ошибок в каждой группе (null — нет данных),
 *   kind: 'everywhere' (трудно во всех группах, где есть данные, их ≥ 2) | 'one' (трудно только
 *   в одной, в остальных легко; hardIn — её homeworkId) | null. Сначала «везде», потом «в одной»,
 *   дальше — по самой большой доле ошибок.
 */
export function compareGroups(issues) {
  const list = issues || [];
  const groups = list.map((i) => ({
    homeworkId: i.homeworkId,
    courseId: i.courseId,
    courseTitle: i.courseTitle,
    mode: i.mode,
    status: i.status,
    dueAt: i.dueAt,
    issuedAt: i.issuedAt,
    assigned: i.totals?.assigned ?? 0,
    submitted: i.totals?.submitted ?? 0,
    avgScore: i.totals?.avgScore ?? null,
  }));
  const byGap = new Map();
  for (const i of list) {
    for (const g of i.gaps || []) {
      let row = byGap.get(g.gapId);
      if (!row) {
        row = {
          gapId: g.gapId,
          variant: g.variant,
          number: g.number,
          unit: g.kind,
          ...(g.tf ? { tf: true } : {}),
          sentence: g.sentence,
          answer: g.answer,
          perGroup: {},
        };
        byGap.set(g.gapId, row);
      }
      row.perGroup[i.homeworkId] =
        g.total >= COMPARE_MIN_DONE
          ? { errorPct: g.errorPct, total: g.total, topWrong: g.topWrong?.text ?? null }
          : null;
    }
  }
  const order = { everywhere: 0, one: 1 };
  const gaps = [...byGap.values()].map((row) => {
    const known = Object.entries(row.perGroup).filter(([, v]) => v);
    const hard = known.filter(([, v]) => v.errorPct >= COMPARE_HARD_PCT);
    let kind = null;
    let hardIn = null;
    if (known.length >= 2 && hard.length === known.length) kind = 'everywhere';
    else if (
      known.length >= 2 &&
      hard.length === 1 &&
      known.every(([id, v]) => id === hard[0][0] || v.errorPct <= COMPARE_EASY_PCT)
    ) {
      kind = 'one';
      hardIn = hard[0][0];
    }
    const maxPct = known.reduce((m, [, v]) => Math.max(m, v.errorPct), 0);
    return { ...row, kind, hardIn, maxPct };
  });
  gaps.sort(
    (a, b) =>
      (order[a.kind] ?? 2) - (order[b.kind] ?? 2) ||
      b.maxPct - a.maxPct ||
      a.variant.localeCompare(b.variant) ||
      a.number - b.number
  );
  return { groups, gaps };
}
