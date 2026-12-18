import { describe, expect, it } from '@jest/globals';
import { WebApiError } from '../../api';
import type { ResultGap, ResultStudent } from '../../data/worksheet';
import {
  acceptButtonText,
  acceptErrorText,
  acceptTitle,
  answersText,
  errorCaption,
  unitLabel,
  acceptMessage,
  hardGaps,
  pointsText,
  resultBadge,
  splitSentence,
  resultsSubtitle,
  scoreTone,
  verdictLabel,
  listensText,
  behaviorNote,
} from '../resultsLogic';

const at = (h: number, m: number) => new Date(2026, 11, 15, h, m).toISOString();

const student = (x: Partial<ResultStudent>): ResultStudent => ({
  userId: 'u',
  name: 'А',
  status: 'submitted',
  variant: 'A',
  filled: 4,
  total: 4,
  score: 75,
  points: 3,
  startedAt: null,
  deadlineAt: null,
  submittedAt: null,
  minutes: null,
  awayCount: 0,
  away: false,
  ...x,
});

const gap = (x: Partial<ResultGap>): ResultGap => ({
  gapId: 'g',
  variant: 'A',
  number: 1,
  exercise: 1,
  item: 1,
  kind: 'write',
  answer: 'haben',
  sentence: '…',
  accepted: [],
  total: 2,
  correct: 1,
  half: 0,
  wrong: 1,
  none: 0,
  errorPct: 50,
  topWrong: { text: 'hast', count: 1, value: 'hast' },
  ...x,
});

describe('итоги теста', () => {
  it('подзаголовок урока — время начала и фактического конца', () => {
    expect(
      resultsSubtitle({
        mode: 'live',
        issuedAt: at(10, 0),
        dueAt: at(10, 20),
        closedAt: at(10, 15),
        status: 'closed',
      } as never)
    ).toBe('На уроке · 15 декабря, 10:00–10:15 · закончен');
  });

  it('баллы с половинками через запятую, без сдачи — пусто', () => {
    expect(pointsText(student({ points: 2.5 }))).toBe('2,5 из 4');
    expect(pointsText(student({ points: null }))).toBe('');
  });

  it('цвет балла и список трудных пропусков', () => {
    expect([scoreTone(90), scoreTone(60), scoreTone(10), scoreTone(null)]).toEqual([
      'success',
      'warning',
      'error',
      'neutral',
    ]);
    expect(hardGaps([gap({}), gap({ errorPct: 0 }), gap({ total: 0 })])).toHaveLength(1);
  });

  it('окно «Засчитать всем»: сколько изменится и когда никого', () => {
    const g = gap({});
    expect(
      acceptMessage(
        {
          applied: false,
          affected: 2,
          changes: [
            { userId: 'a', oldScore: 50, score: 75 },
            { userId: 'b', oldScore: 25, score: 50 },
          ],
        },
        g
      )
    ).toBe(
      'Ответ «hast» будет засчитан как верный. Балл изменится у 2 учеников — у всех вырастет.'
    );
    expect(acceptMessage({ applied: false, affected: 0, changes: [] }, g)).toContain(
      'баллы не изменятся'
    );
  });

  it('ошибки «Засчитать всем» и вердикты', () => {
    expect(acceptErrorText(new WebApiError('unknown', 400, 'already'))).toBe(
      'Этот ответ уже засчитывается.'
    );
    expect(acceptErrorText(new WebApiError('unknown', 409, 'snapshot'))).toContain(
      'Итоги изменились'
    );
    expect(acceptErrorText(new Error('x'))).toBeNull();
    expect(verdictLabel({ verdict: 'correct', accepted: true } as never).label).toBe('засчитано');
    expect(verdictLabel({ verdict: 'none', accepted: false } as never).tone).toBe('neutral');
    expect(verdictLabel({ verdict: 'partial', accepted: false, points: 0.7 } as never)).toEqual({
      label: 'частично, 0,7',
      tone: 'warning',
    });
  });

  it('значок без балла и подсветка пропуска в предложении', () => {
    expect(resultBadge(student({})).label).toBe('Сдал');
    expect(resultBadge(student({ status: 'writing', away: true })).label).toBe('Вне приложения');
    expect(splitSentence('Wir [haben] gestern … (spielen)')).toEqual({
      before: 'Wir ',
      gap: 'haben',
      after: ' gestern … (spielen)',
    });
    expect(splitSentence('без пропуска').gap).toBeNull();
  });
});

describe('сборка в итогах (Tests 33)', () => {
  const order = {
    gapId: 'i4',
    variant: 'A',
    number: 4,
    exercise: 2,
    item: 1,
    kind: 'order' as const,
    answer: 'Ich kann gut schwimmen.',
    sentence: 'Я могу хорошо плавать.',
    accepted: ['Gut kann ich schwimmen.'],
    total: 9,
    correct: 3,
    half: 4,
    wrong: 2,
    none: 0,
    errorPct: 67,
    topWrong: {
      text: 'kann Ich gut schwimmen.',
      count: 4,
      value: ['kann', 'Ich', 'gut', 'schwimmen.'],
    },
  };
  const writeGap = {
    ...order,
    kind: 'write' as const,
    half: 1,
    accepted: ['habe', 'hab'],
    answer: 'hat',
  };

  it('подписи: «предложение 4» и «частично», у пропуска — как раньше', () => {
    expect(unitLabel(order)).toBe('предложение 4');
    expect(unitLabel(writeGap)).toBe('пропуск 4');
    expect(unitLabel({ ...writeGap, kind: 'choice', tf: true })).toBe('утверждение 4');
    expect(errorCaption(order, 'Вариант A · ')).toBe(
      'Вариант A · предложение 4 · ошибок 67 % · частично 4'
    );
    expect(errorCaption(writeGap, '')).toBe('пропуск 4 · ошибок 67 %');
  });

  it('верные ответы: порядки через « · », пропуски через запятую', () => {
    expect(answersText(order)).toBe('Ich kann gut schwimmen. · Gut kann ich schwimmen.');
    expect(answersText(writeGap)).toBe('hat, habe, hab');
  });

  it('«засчитать всем»: у сборки без длинной цитаты в кнопке', () => {
    expect(acceptButtonText(order)).toBe('Засчитать этот порядок всем');
    expect(acceptTitle(order)).toBe('Засчитать этот порядок всем?');
    expect(acceptButtonText(writeGap)).toBe('Засчитать «kann Ich gut schwimmen.» всем');
    // Фраза диалога длиннее 30 знаков (Tests 51) — без цитаты
    const phrase = {
      ...writeGap,
      topWrong: { text: 'Ich hätte gern ein Glas Wasser, bitte.', count: 2, value: 'x' },
    };
    expect(acceptButtonText(phrase)).toBe('Засчитать этот ответ всем');
    expect(acceptMessage({ affected: 0, changes: [] } as never, order)).toMatch(
      /^Порядок «kann Ich/
    );
  });
});

describe('listensText (Tests 64)', () => {
  it('одно задание — коротко, несколько — с номерами, без аудио — null', () => {
    expect(listensText([{ exercise: 2, played: 1, plays: 2 }])).toBe('Слушал аудио: 1 из 2');
    expect(
      listensText([
        { exercise: 1, played: 2, plays: 2 },
        { exercise: 3, played: 4, plays: null },
      ])
    ).toBe('Слушал аудио: задание 1 — 2 из 2, задание 3 — 4 раза');
    expect(listensText([])).toBeNull();
    expect(listensText(undefined)).toBeNull();
  });
});

describe('behaviorNote (Tests 88)', () => {
  it('выходы и скриншоты через точку, нули не показываем', () => {
    expect(behaviorNote(0, 0)).toBe('');
    expect(behaviorNote(2)).toBe('выходил 2 раза');
    expect(behaviorNote(0, 1)).toBe('скриншот ×1');
    expect(behaviorNote(5, 3)).toBe('выходил 5 раз · скриншот ×3');
  });
});
