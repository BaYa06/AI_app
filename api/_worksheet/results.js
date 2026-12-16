/**
 * Итоги теста с пропусками (plan/new/test_builder.md, Tests 7). Чистые функции без базы:
 * статус попытки, когда попытка кончается сама, баллы, «где ошибаются», «засчитать всем».
 *
 * Попытка — строка worksheet_attempts: { id, user_id, variant_id, answers, started_at,
 * deadline_at, submitted_at, score, points }.
 */

import { checkGap, checkOrder, clean, orderWordsOf, scoreAnswers } from './check.js';
import { findGap, findVariant, isGap, isOrder, isOrderItem, listGaps, LIMITS } from './model.js';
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

/** Предложение текстом: нужный пропуск — [ответ], остальные — «…», подсказка в скобках */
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
  return item.hint ? `${body} (${item.hint})` : body;
}

function wrongLabel(gap, response) {
  if (gap.kind === 'choice') {
    return gap.options[Number(response)] ?? null;
  }
  return clean(response);
}

/**
 * «Где ошибаются чаще всего» по сданным попыткам: для каждого пропуска — сколько верно,
 * полбалла, неверно, без ответа; частый неверный ответ; доля ошибок (всё, кроме «верно»).
 * topWrong.value — что передать в planAccept: текст («пишет») или номер варианта («выбор»).
 * Сортировка: больше ошибок — выше, при равенстве — по номеру.
 */
export function gapStats(snapshot, attempts) {
  const done = (attempts || []).filter((a) => a.submitted_at);
  const out = [];
  for (const variant of snapshot?.variants || []) {
    const mine = done.filter((a) => a.variant_id === variant.id);
    const gaps = listGaps(variant);
    for (const { gap, number, exercise, item, bank } of gaps) {
      const counts = { correct: 0, half: 0, wrong: 0, none: 0 };
      const wrongs = new Map(); // текст → { count, value } (value для «Засчитать всем»)
      for (const a of mine) {
        const response = a.answers?.[gap.gap];
        const { verdict } = checkGap(gap, response, snapshot.lang, { bank });
        counts[verdict]++;
        if (verdict === 'wrong' || verdict === 'half') {
          const label = wrongLabel(gap, response);
          if (label) {
            const seen = wrongs.get(label);
            const value = gap.kind === 'choice' ? Number(response) : label;
            wrongs.set(label, { count: (seen?.count || 0) + 1, value: seen?.value ?? value });
          }
        }
      }
      const top = [...wrongs].sort(
        (x, y) => y[1].count - x[1].count || x[0].localeCompare(y[0])
      )[0];
      const total = mine.length;
      const itemObj = variant.exercises[exercise - 1].items[item - 1];
      out.push({
        gapId: gap.gap,
        variant: variant.id,
        number,
        exercise,
        item,
        kind: gap.kind,
        answer: gap.kind === 'choice' ? gap.options[gap.correct] : gap.answers[0],
        sentence: sentenceText(itemObj, gap.gap),
        accepted:
          gap.kind === 'choice'
            ? (gap.accepted || []).map((i) => gap.options[i])
            : [...(gap.accepted || [])],
        total,
        ...counts,
        errorPct: total ? Math.round((100 * (total - counts.correct)) / total) : 0,
        topWrong: top ? { text: top[0], count: top[1].count, value: top[1].value } : null,
      });
    }
  }
  return out.sort((a, b) => b.errorPct - a.errorPct || a.number - b.number);
}

/**
 * «Засчитать всем» (Tests 7): новый снимок с ответом в accepted пропуска и пересчёт сданных попыток.
 * @param answer — текст («пишет») или исходный номер варианта («выбор»)
 * @returns { error } или { snapshot, changes: [{ attemptId, userId, oldScore, score, points, maxPoints }] }
 *   error: gap — нет пропуска; answer — пусто/длинно/нет такого варианта; already — уже засчитывается.
 */
export function planAccept(snapshot, gapId, answer, attempts) {
  const next = JSON.parse(JSON.stringify(snapshot));
  const found = findGap(next, gapId);
  if (!found) {
    return { error: 'gap' };
  }
  const { gap, variant, bank } = found;
  let value;
  if (gap.kind === 'choice') {
    value = Number(answer);
    if (!Number.isInteger(value) || value < 0 || value >= gap.options.length) {
      return { error: 'answer' };
    }
  } else {
    value = typeof answer === 'string' ? answer.trim() : '';
    if (!value || value.length > LIMITS.answer) {
      return { error: 'answer' };
    }
  }
  if (checkGap(gap, value, next.lang, { bank }).verdict === 'correct') {
    return { error: 'already' };
  }
  gap.accepted = [...(gap.accepted || []), value];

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
 * Разбор попытки по пропускам (карточка ученика у учителя, Tests 7/14): предложение с ответом
 * в скобках, верный ответ, ответ ученика текстом, вердикт и баллы.
 */
export function attemptReview(snapshot, attempt) {
  const variant = findVariant(snapshot, attempt.variant_id) || { exercises: [] };
  const scored = scoreAttempt(snapshot, attempt);
  const gaps = listGaps(variant).map(({ gap, number, exercise, item }) => ({
    gapId: gap.gap,
    number,
    exercise,
    item,
    kind: gap.kind,
    sentence: sentenceText(variant.exercises[exercise - 1].items[item - 1], gap.gap),
    answer: shownAnswer(gap),
    given: givenText(gap, attempt.answers?.[gap.gap]),
    ...scored.gaps[gap.gap],
  }));
  return { points: scored.points, maxPoints: scored.maxPoints, gaps };
}

/**
 * Разбор для телефона ученика (Tests 19): упражнения и предложения как в тесте, а в каждом
 * пропуске — его ответ, верный ответ и вердикт. Номера пропусков сквозные.
 */
export function studentReview(snapshot, attempt) {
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
      ...(isOrder(ex) ? { mode: 'order' } : {}),
      items: ex.items.map((item) =>
        isOrderItem(item)
          ? orderReview(item, ex, attempt, scored)
          : {
              id: item.id,
              ...(item.hint ? { hint: item.hint } : {}),
              parts: item.parts.map((p) => {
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
              }),
            }
      ),
    })),
  };
}

/**
 * Разбор предложения-сборки (Tests 30): слова ученика с отметкой «на месте», верный порядок
 * (тот, с которым сравнивали), комментарий учителя.
 */
function orderReview(item, ex, attempt, scored) {
  const res = scored.gaps[item.id] || checkOrder(item, null);
  const given = orderWordsOf(attempt.answers?.[item.id]) || [];
  return {
    id: item.id,
    kind: 'order',
    ...(ex.hideTranslation ? {} : { prompt: String(item.prompt ?? '') }),
    given: given.map((text, i) => ({ text, ok: res.order[i] === text })),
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
