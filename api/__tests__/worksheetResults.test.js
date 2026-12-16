/**
 * Итоги теста с пропусками (plan/new/test_builder.md, Tests 7): статус, автосдача, алмазы,
 * «где ошибаются», «засчитать всем». Чистые функции.
 */
import { describe, expect, it } from '@jest/globals';

import { listGaps, parseMarkup } from '../_worksheet/model.js';
import {
  compareGroups,
  attemptStatus,
  filledCount,
  endedByExit,
  forcedEnd,
  gapStats,
  planAccept,
  scoreAttempt,
  sentenceText,
  submissionOutcome,
} from '../_worksheet/results.js';

const NOW = Date.parse('2026-12-15T10:00:00Z');
const at = (min) => new Date(NOW + min * 60000).toISOString();

const snapshot = () => ({
  v: 1,
  lang: 'de',
  variants: [
    {
      id: 'A',
      exercises: parseMarkup(`# Perfekt
Der Chef [hat] sehr lange [gesprochen]. (sprechen)
Nein, sie hat nicht viel [fotografiert]. (fotografieren)
Die Schüler [haben] den Text {gelesen|gelest|lesen}. (lesen)`).exercises,
    },
  ],
});
const ids = listGaps(snapshot().variants[0]).map((g) => g.gap.gap); // g1..g5
const [HAT, GESPROCHEN, FOTO, HABEN, GELESEN] = ids;

const attempt = (id, answers, extra = {}) => ({
  id,
  user_id: `u-${id}`,
  variant_id: 'A',
  answers,
  started_at: at(-20),
  deadline_at: null,
  submitted_at: at(-1),
  ...extra,
});

describe('filledCount и attemptStatus', () => {
  it('пустые ответы не считаются, номер варианта 0 — считается', () => {
    expect(filledCount({ a: 'hat', b: '  ', c: null, d: 0 })).toBe(2);
    expect(filledCount(null)).toBe(0);
  });

  it('не начал / пишет / сдал', () => {
    expect(attemptStatus({ id: null })).toBe('not_started');
    expect(attemptStatus({ id: 'a', submitted_at: null })).toBe('writing');
    expect(attemptStatus({ id: 'a', submitted_at: at(0) })).toBe('submitted');
  });
});

describe('выход завершает тест (Tests 28)', () => {
  const locked = { due_at: at(30), settings: { mode: 'live', exitControl: true, exitLock: true } };
  const away = (sec) => ({
    id: 'a',
    submitted_at: null,
    deadline_at: null,
    away_at: new Date(NOW - sec * 1000).toISOString(),
  });

  it('ушёл дольше 3 с — конец в момент ухода; короче или без замка — нет', () => {
    expect(forcedEnd(locked, away(10), NOW).toISOString()).toBe(away(10).away_at);
    expect(forcedEnd(locked, away(2), NOW)).toBeNull();
    const noLock = { ...locked, settings: { ...locked.settings, exitLock: false } };
    expect(forcedEnd(noLock, away(60), NOW)).toBeNull();
  });

  it('endedByExit — сданная попытка с непогашенной отметкой ухода', () => {
    const done = { ...away(10), submitted_at: at(0) };
    expect(endedByExit(locked, done)).toBe(true);
    expect(endedByExit(locked, { ...done, away_at: null })).toBe(false);
    expect(endedByExit(locked, away(10))).toBe(false);
    expect(endedByExit({ settings: { mode: 'live' } }, done)).toBe(false);
  });
});

describe('forcedEnd', () => {
  const writing = (deadline) => ({ id: 'a', submitted_at: null, deadline_at: deadline });

  it('время на тест вышло — конец в момент deadline', () => {
    const hw = { due_at: at(60), settings: { mode: 'homework' } };
    expect(forcedEnd(hw, writing(at(-2)), NOW).toISOString()).toBe(at(-2));
    expect(forcedEnd(hw, writing(at(2)), NOW)).toBeNull();
    expect(forcedEnd(hw, writing(null), NOW)).toBeNull(); // задание без времени — сам решает
  });

  it('урок кончился — конец урока, даже если личное время ещё есть', () => {
    const hw = { due_at: at(-1), settings: { mode: 'live' } };
    expect(forcedEnd(hw, writing(at(5)), NOW).toISOString()).toBe(at(-1));
  });

  it('учитель закрыл — момент закрытия; сданную и не начатую не трогаем', () => {
    const hw = { due_at: at(60), settings: { mode: 'homework', closedAt: at(-3) } };
    expect(forcedEnd(hw, writing(null), NOW).toISOString()).toBe(at(-3));
    expect(forcedEnd(hw, { id: 'a', submitted_at: at(-5) }, NOW)).toBeNull();
    expect(forcedEnd(hw, { id: null }, NOW)).toBeNull();
  });
});

describe('submissionOutcome', () => {
  it('задание: после срока — опоздание без алмазов', () => {
    const hw = { due_at: at(0), settings: { mode: 'homework' } };
    expect(submissionOutcome(hw, { answers: { x: 'a' } }, new Date(at(-1)))).toEqual({
      late: false,
      reward: true,
    });
    expect(submissionOutcome(hw, { answers: { x: 'a' } }, new Date(at(1)))).toEqual({
      late: true,
      reward: false,
    });
  });

  it('урок не опаздывает; пустая попытка без алмазов', () => {
    const hw = { due_at: at(0), settings: { mode: 'live' } };
    expect(submissionOutcome(hw, { answers: { x: 'a' } }, new Date(at(1)))).toEqual({
      late: false,
      reward: true,
    });
    expect(submissionOutcome(hw, { answers: {} }, new Date(at(-1)))).toEqual({
      late: false,
      reward: false,
    });
  });
});

describe('sentenceText', () => {
  it('нужный пропуск с ответом, остальные — многоточие, подсказка в скобках', () => {
    const item = snapshot().variants[0].exercises[0].items[0];
    expect(sentenceText(item, GESPROCHEN)).toBe('Der Chef … sehr lange [gesprochen]. (sprechen)');
    const choiceItem = snapshot().variants[0].exercises[0].items[2];
    expect(sentenceText(choiceItem, GELESEN)).toBe('Die Schüler … den Text [gelesen]. (lesen)');
  });
});

describe('gapStats', () => {
  const attempts = [
    attempt('1', {
      [HAT]: 'hat',
      [GESPROCHEN]: 'gesprecht',
      [FOTO]: 'photographiert',
      [HABEN]: 'haben',
      [GELESEN]: 1,
    }),
    attempt('2', {
      [HAT]: 'hat',
      [GESPROCHEN]: 'gesprecht',
      [FOTO]: 'fotografiert',
      [HABEN]: 'haben',
      [GELESEN]: 0,
    }),
    attempt('3', {
      [HAT]: 'Hat',
      [GESPROCHEN]: 'Gesprochen',
      [FOTO]: 'photographiert',
      [GELESEN]: 1,
    }),
    attempt('4', { [HAT]: 'hast' }, { submitted_at: null }), // ещё пишет — не считается
  ];

  it('сортирует по доле ошибок и находит частый неверный ответ', () => {
    const stats = gapStats(snapshot(), attempts);
    expect(stats.map((s) => [s.number, s.errorPct])).toEqual([
      [2, 67],
      [3, 67],
      [5, 67],
      [4, 33],
      [1, 0],
    ]);
    const g2 = stats[0];
    expect(g2).toMatchObject({ total: 3, correct: 1, wrong: 2, none: 0, answer: 'gesprochen' });
    expect(g2.topWrong).toEqual({ text: 'gesprecht', count: 2, value: 'gesprecht' });
    expect(stats.find((s) => s.number === 5).topWrong).toEqual({
      text: 'gelest',
      count: 2,
      value: 1,
    }); // «выбор»: номер варианта для «Засчитать всем»
    expect(stats.find((s) => s.number === 4)).toMatchObject({ none: 1, topWrong: null });
  });

  it('без сданных попыток — нули', () => {
    const stats = gapStats(snapshot(), [attempts[3]]);
    expect(stats.every((s) => s.total === 0 && s.errorPct === 0)).toBe(true);
  });
});

describe('planAccept', () => {
  const attempts = [
    attempt('1', {
      [HAT]: 'hat',
      [GESPROCHEN]: 'gesprochen',
      [FOTO]: 'photographiert',
      [HABEN]: 'haben',
      [GELESEN]: 0,
    }),
    attempt('2', { [HAT]: 'hat', [FOTO]: 'Photographiert' }),
    attempt('3', { [FOTO]: 'photographiert' }, { submitted_at: null }),
    attempt('4', { [FOTO]: 'fotografiert' }),
  ];

  it('засчитать текст: новый снимок и пересчёт только у тех, кто так ответил и сдал', () => {
    const snap = snapshot();
    const before = JSON.stringify(snap);
    const plan = planAccept(snap, FOTO, ' photographiert ', attempts);
    expect(JSON.stringify(snap)).toBe(before); // исходный снимок не меняется
    expect(listGaps(plan.snapshot.variants[0])[2].gap.accepted).toEqual(['photographiert']);
    expect(plan.changes).toEqual([
      { attemptId: '1', userId: 'u-1', oldScore: 80, score: 100, points: 5, maxPoints: 5 },
      { attemptId: '2', userId: 'u-2', oldScore: 20, score: 40, points: 2, maxPoints: 5 },
    ]);
    expect(scoreAttempt(plan.snapshot, attempts[0]).score).toBe(100);
  });

  it('засчитать вариант выбора по номеру', () => {
    const plan = planAccept(snapshot(), GELESEN, 1, [attempt('1', { [GELESEN]: 1 })]);
    expect(listGaps(plan.snapshot.variants[0])[4].gap.accepted).toEqual([1]);
    expect(plan.changes).toHaveLength(1);
  });

  it('ошибки: нет пропуска, пустой или чужой ответ, уже засчитывается', () => {
    expect(planAccept(snapshot(), 'g99', 'x', [])).toEqual({ error: 'gap' });
    expect(planAccept(snapshot(), FOTO, '  ', [])).toEqual({ error: 'answer' });
    expect(planAccept(snapshot(), FOTO, 'x'.repeat(61), [])).toEqual({ error: 'answer' });
    expect(planAccept(snapshot(), GELESEN, 7, [])).toEqual({ error: 'answer' });
    expect(planAccept(snapshot(), GELESEN, 0, [])).toEqual({ error: 'already' });
    expect(planAccept(snapshot(), FOTO, 'Fotografiert', [])).toEqual({ error: 'already' });
  });
});

describe('compareGroups (Tests 27)', () => {
  const gap = (gapId, number, errorPct, total = 10) => ({
    gapId,
    variant: 'A',
    number,
    sentence: `s${number}`,
    answer: 'a',
    total,
    errorPct,
    topWrong: errorPct ? { text: 'x', count: 1, value: 'x' } : null,
  });
  const issue = (homeworkId, gaps) => ({
    homeworkId,
    courseId: `c-${homeworkId}`,
    courseTitle: homeworkId.toUpperCase(),
    mode: 'homework',
    status: 'closed',
    totals: { assigned: 12, submitted: 10, avgScore: 70 },
    gaps,
  });

  it('трудно везде, трудно в одной группе, остальное — по доле ошибок', () => {
    const out = compareGroups([
      issue('h1', [gap('g1', 1, 10), gap('g2', 2, 80), gap('g3', 3, 60), gap('g4', 4, 40)]),
      issue('h2', [gap('g1', 1, 20), gap('g2', 2, 10), gap('g3', 3, 70), gap('g4', 4, 30)]),
    ]);
    expect(out.groups.map((g) => [g.homeworkId, g.submitted, g.avgScore])).toEqual([
      ['h1', 10, 70],
      ['h2', 10, 70],
    ]);
    expect(out.gaps.map((g) => [g.gapId, g.kind, g.hardIn])).toEqual([
      ['g3', 'everywhere', null],
      ['g2', 'one', 'h1'],
      ['g4', null, null],
      ['g1', null, null],
    ]);
    expect(out.gaps[0].perGroup.h2).toEqual({ errorPct: 70, total: 10, topWrong: 'x' });
  });

  it('мало сданных работ — данных нет; одна группа — без вывода', () => {
    const out = compareGroups([
      issue('h1', [gap('g1', 1, 90)]),
      issue('h2', [gap('g1', 1, 90, 2)]),
    ]);
    expect(out.gaps[0].perGroup.h2).toBeNull();
    expect(out.gaps[0].kind).toBeNull();
    expect(compareGroups([]).gaps).toEqual([]);
  });

  it('пропуск только в одной выдаче (тест правили) — сравнивать не с чем', () => {
    const out = compareGroups([issue('h1', [gap('g9', 5, 90)]), issue('h2', [])]);
    expect(out.gaps[0]).toMatchObject({ gapId: 'g9', kind: null, maxPct: 90 });
  });
});
