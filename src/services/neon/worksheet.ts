/**
 * Тест с пропусками у ученика (plan/new/test_builder.md, этап 4): api/progress.js?action=worksheet-*
 * v: 2 — приложение умеет банк слов и «Собери предложение» (Tests 35); без него сервер такой тест
 * не открывает (426 update). v: 3 — диалог (Tests 49): имя, перевод, строки без пропуска; старому
 * приложению сервер отдаёт диалог обычными строками («Kellner: …»). v: 4 — аудио в задании
 * (Tests 62): тест с аудио сервер отдаёт только с ним. v: 5 — картинки в вопросах (Tests 69).
 * v: 6 — текст для чтения (Tests 75).
 */
const APP_LEVEL = 6;
/** Тот же уровень — в test?action=join: вход в тест на уроке по коду (Tests 83) */
export const WORKSHEET_APP_LEVEL = APP_LEVEL;
import { callProgressApiResult, type TeacherApiReason } from './core';
import type {
  WorksheetAnswers,
  WorksheetAudioFiles,
  WorksheetResult,
  WorksheetSession,
  WorksheetSubmitResult,
} from '../worksheet';

/** closed — урок кончился / учитель закрыл, а тест не начат; остальное — сеть, 404 и т. п. */
export type WorksheetFail = { ok: false; reason: 'closed' | TeacherApiReason; status: number };

export const worksheetApi = {
  /**
   * Файлы теста до старта (Tests 62, общее правило 4): аудио качаем до таймера. Попытку не
   * создаёт, время не идёт.
   */
  async prepareWorksheet(
    homeworkId: string
  ): Promise<{ ok: true; files: WorksheetAudioFiles } | WorksheetFail> {
    const res = await callProgressApiResult<WorksheetAudioFiles>('worksheet-prepare', {
      method: 'POST',
      body: { homeworkId, v: APP_LEVEL },
    });
    if (res.ok) return { ok: true, files: res.data };
    return { ok: false, status: res.status, reason: res.reason };
  },

  /**
   * Прослушивание с начала (Tests 62): +1 на сервере. no_plays — прослушивания кончились;
   * network — не дошло (слушаем, телефон дошлёт позже).
   */
  async playWorksheetAudio(
    homeworkId: string,
    exerciseId: string
  ): Promise<
    | { ok: true; played: number; left: number | null }
    | { ok: false; reason: 'no_plays' | 'refused' | 'network' }
  > {
    const res = await callProgressApiResult<{ played: number; left: number | null }>(
      'worksheet-play',
      { method: 'POST', body: { homeworkId, exerciseId, v: APP_LEVEL } }
    );
    if (res.ok) return { ok: true, played: res.data.played, left: res.data.left };
    if (res.status === 409 && res.error === 'no_plays') return { ok: false, reason: 'no_plays' };
    return { ok: false, reason: res.status >= 400 && res.status < 500 ? 'refused' : 'network' };
  },

  /** Скриншот теста или разбора (Tests 88): +1 учителю; не дошло — не страшно, не повторяем */
  async reportWorksheetCapture(homeworkId: string): Promise<void> {
    await callProgressApiResult<{ captures: number }>('worksheet-capture', {
      method: 'POST',
      body: { homeworkId },
    });
  },

  /** Начать тест или вернуться в начатый: та же попытка и сохранённые ответы (Tests 16) */
  async startWorksheet(
    homeworkId: string
  ): Promise<{ ok: true; session: WorksheetSession } | WorksheetFail> {
    const res = await callProgressApiResult<WorksheetSession>('worksheet-start', {
      method: 'POST',
      body: { homeworkId, v: APP_LEVEL },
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
  /**
   * Вышел / вернулся. ended — сервер сдал тест, потому что ученик не был в приложении дольше 3 с
   * при «выход завершает тест» (Tests 28). Ошибка сети — { ok: false, ended: false }.
   */
  async worksheetPresence(
    homeworkId: string,
    state: 'away' | 'back'
  ): Promise<{ ok: boolean; ended: boolean }> {
    const res = await callProgressApiResult<{ ended?: boolean }>(`worksheet-${state}`, {
      method: 'POST',
      body: { homeworkId },
    });
    return { ok: res.ok, ended: res.ok && !!res.data?.ended };
  },

  /** Пройти ещё раз (Tests 18): попытка открывается заново */
  async retakeWorksheet(
    homeworkId: string
  ): Promise<{ ok: true; session: WorksheetSession } | WorksheetFail> {
    const res = await callProgressApiResult<WorksheetSession>('worksheet-retake', {
      method: 'POST',
      // v — чтобы новая попытка пришла с диалогом, а не старым видом (Tests 49)
      body: { homeworkId, v: APP_LEVEL },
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
      params: { homeworkId, v: String(APP_LEVEL) },
    });
    if (res.ok) return { ok: true, result: res.data };
    return { ok: false, status: res.status, reason: res.reason };
  },
};
