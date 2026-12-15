/**
 * Итоги теста с пропусками (plan/new/test_builder.md, Tests 7). Чистые функции без базы:
 * статус попытки, когда попытка кончается сама, баллы, «где ошибаются», «засчитать всем».
 *
 * Попытка — строка worksheet_attempts: { id, user_id, variant_id, answers, started_at,
 * deadline_at, submitted_at, score, points }.
 */

import { checkGap, clean, scoreAnswers } from './check.js';
import { findGap, findVariant, isGap, listGaps, LIMITS } from './model.js';

const time = (v) => (v ? new Date(v).getTime() : null);

/** Сколько пропусков заполнено (пустые строки не считаются) */
export function filledCount(answers) {
  return Object.values(answers || {}).filter(
    (v) => v !== null && v !== undefined && String(v).trim() !== ''
  ).length;
}

/** not_started | writing | submitted */
export function attemptStatus(attempt) {
  if (!attempt?.id) {
    return 'not_started';
  }
  return attempt.submitted_at ? 'submitted' : 'writing';
}

/**
 * Когда несданная попытка кончается сама: раньшее из «время на тест вышло», «учитель закрыл»
 * и (на уроке) «урок кончился». null — пока не кончилась (или не начата / уже сдана).
 * @param hw — { due_at, settings }
 */
export function forcedEnd(hw, attempt, now = Date.now()) {
  if (!attempt?.id || attempt.submitted_at) {
    return null;
  }
  const ends = [time(attempt.deadline_at), time(hw.settings?.closedAt)];
  if (hw.settings?.mode === 'live') {
    ends.push(time(hw.due_at));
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
    for (const { gap, number, exercise, item } of gaps) {
      const counts = { correct: 0, half: 0, wrong: 0, none: 0 };
      const wrongs = new Map(); // текст → { count, value } (value для «Засчитать всем»)
      for (const a of mine) {
        const response = a.answers?.[gap.gap];
        const { verdict } = checkGap(gap, response, snapshot.lang);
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
  const { gap, variant } = found;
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
  if (checkGap(gap, value, next.lang).verdict === 'correct') {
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
      items: ex.items.map((item) => ({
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
      })),
    })),
  };
}
