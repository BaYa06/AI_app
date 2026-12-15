/** Тест с пропусками у ученика (plan/new/test_builder.md, этап 4): api/progress.js?action=worksheet-* */
import { callProgressApiResult, type TeacherApiReason } from './core';
import type { WorksheetAnswers, WorksheetSession } from '../worksheet';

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
};
