/** Тест с пропусками у ученика (plan/new/test_builder.md, этап 4): api/progress.js?action=worksheet-* */
import { callProgressApiResult, type TeacherApiReason } from './core';
import type {
  WorksheetAnswers,
  WorksheetResult,
  WorksheetSession,
  WorksheetSubmitResult,
} from '../worksheet';

/** closed — урок кончился / учитель закрыл, а тест не начат; остальное — сеть, 404 и т. п. */
export type WorksheetFail = { ok: false; reason: 'closed' | TeacherApiReason; status: number };

export const worksheetApi = {
  /** Начать тест или вернуться в начатый: та же попытка и сохранённые ответы (Tests 16) */
  async startWorksheet(
    homeworkId: string
  ): Promise<{ ok: true; session: WorksheetSession } | WorksheetFail> {
    const res = await callProgressApiResult<WorksheetSession>('worksheet-start', {
      method: 'POST',
      body: { homeworkId },
    });
    if (res.ok) return { ok: true, session: res.data };
    return {
      ok: false,
      status: res.status,
      reason: res.status === 409 && res.error === 'closed' ? 'closed' : res.reason,
    };
  },

  /**
   * Сохранить ответы целиком (Tests 17). submitted — попытку уже сдал сервер (время вышло,
   * учитель закончил урок). null — не дошло, повторим.
   */
  async saveWorksheet(
    homeworkId: string,
    answers: WorksheetAnswers
  ): Promise<{ submitted: boolean } | null> {
    const res = await callProgressApiResult<{ submitted: boolean }>('worksheet-save', {
      method: 'POST',
      body: { homeworkId, answers },
    });
    return res.ok ? { submitted: res.data.submitted } : null;
  },

  /** Сдать (Tests 18). null — не дошло (нет сети), ответы остаются в телефоне */
  async submitWorksheet(
    homeworkId: string,
    answers: WorksheetAnswers
  ): Promise<WorksheetSubmitResult | null> {
    const res = await callProgressApiResult<WorksheetSubmitResult>('worksheet-submit', {
      method: 'POST',
      body: { homeworkId, answers },
    });
    return res.ok ? res.data : null;
  },

  /** Контроль выхода (Tests 18): ушёл из приложения / вернулся. false — не дошло */
  async worksheetPresence(homeworkId: string, state: 'away' | 'back'): Promise<boolean> {
    const res = await callProgressApiResult(`worksheet-${state}`, {
      method: 'POST',
      body: { homeworkId },
    });
    return res.ok;
  },

  /** Пройти ещё раз (Tests 18): попытка открывается заново */
  async retakeWorksheet(
    homeworkId: string
  ): Promise<{ ok: true; session: WorksheetSession } | WorksheetFail> {
    const res = await callProgressApiResult<WorksheetSession>('worksheet-retake', {
      method: 'POST',
      body: { homeworkId },
    });
    if (res.ok) return { ok: true, session: res.data };
    return {
      ok: false,
      status: res.status,
      reason: res.status === 409 && res.error === 'closed' ? 'closed' : res.reason,
    };
  },

  /** Результат и разбор (Tests 19). not_submitted — тест ещё не сдан */
  async loadWorksheetResult(
    homeworkId: string
  ): Promise<{ ok: true; result: WorksheetResult } | WorksheetFail> {
    const res = await callProgressApiResult<WorksheetResult>('worksheet-result', {
      params: { homeworkId },
    });
    if (res.ok) return { ok: true, result: res.data };
    return { ok: false, status: res.status, reason: res.reason };
  },
};
