import { describe, expect, it } from '@jest/globals';
import { WebApiError } from '../../api';
import type { ResultGap, ResultStudent } from '../../data/worksheet';
import {
  acceptErrorText,
  acceptMessage,
  hardGaps,
  pointsText,
  resultBadge,
  splitSentence,
  resultsSubtitle,
  scoreTone,
  verdictLabel,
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
