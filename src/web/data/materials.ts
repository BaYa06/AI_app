/**
 * Материалы курса в кабинете (plan/new/web_redesign.md, WebUI 6–8): учебники курса и их модули,
 * свои наборы курса (вместе со скрытыми), кто сколько учит. Сервер тот же, что у телефона:
 * api/books.js (course-plan, set-unit-open, detach-from-course), api/data.js (loadSets),
 * api/teacher.js (course-set-stats, toggle-set-hidden). Бросает только WebApiError.
 */
import { callDataApi, callTeacherApi } from '@/services/neon/core';
import { apiFetch } from '@/services/api/client';
import type { CoursePlan } from '@/types/books';
import { WebApiError, classifyStatus } from '../api';
import { previewMode } from '../preview';
import { ownSetsOfCourse, type SetRow } from '../courses/materialsLogic';

export type OwnSet = {
  id: string;
  title: string;
  totalCards: number;
  hidden: boolean;
  createdAt: number;
};

/** Статистика набора в курсе: сколько учеников начали и прошли (course-set-stats) */
export type SetStat = {
  setId: string;
  totalCards: number;
  studentsStarted: number;
  studentsCompleted: number;
  progressPct: number;
};

type CallOpts = {
  method?: 'GET' | 'POST';
  body?: Record<string, unknown>;
  params?: Record<string, string>;
};

/** api/books.js: ошибка с reason (например other_org) — в WebApiError.message */
export async function booksCall<T>(action: string, opts: CallOpts = {}): Promise<T> {
  const method = opts.method ?? 'GET';
  const res = await apiFetch<T>('books', {
    method,
    query: { action, ...(opts.params || {}) },
    body: method === 'POST' ? opts.body || {} : undefined,
  });
  if (res.ok) return res.json;
  if (!res.response) throw new WebApiError('network');
  const reason = (res.json && (res.json.reason || res.json.error)) || undefined;
  const err = new WebApiError(classifyStatus(res.status), res.status, reason);
  if (res.json && typeof res.json === 'object') err.details = res.json;
  throw err;
}

async function teacherCall<T>(action: string, opts: CallOpts = {}): Promise<T> {
  const result = await callTeacherApi<T>(action, opts);
  if (result.ok) return result.data;
  throw new WebApiError(classifyStatus(result.status), result.status, result.error);
}

function preview() {
  return previewMode() === 'teacher' && __DEV__
    ? (require('./previewMaterials')
        .PreviewMaterials as typeof import('./previewMaterials').PreviewMaterials)
    : null;
}

export const MaterialsData = {
  async plan(courseId: string): Promise<CoursePlan> {
    const fake = preview();
    if (fake) return fake.plan(courseId);
    return booksCall<CoursePlan>('course-plan', { params: { courseId } });
  },

  async ownSets(courseId: string): Promise<OwnSet[]> {
    const fake = preview();
    if (fake) return fake.ownSets(courseId);
    const rows = await callDataApi<SetRow[]>('loadSets', {}, 'GET');
    if (rows === null) throw new WebApiError('network');
    return ownSetsOfCourse(rows, courseId);
  },

  async stats(courseId: string): Promise<SetStat[]> {
    const fake = preview();
    if (fake) return fake.stats(courseId);
    const data = await teacherCall<{ sets: SetStat[] }>('course-set-stats', {
      params: { courseId },
    });
    return data.sets.map((s) => ({
      setId: s.setId,
      totalCards: Number(s.totalCards) || 0,
      studentsStarted: Number(s.studentsStarted) || 0,
      studentsCompleted: Number(s.studentsCompleted) || 0,
      progressPct: Number(s.progressPct) || 0,
    }));
  },

  async setUnitOpen(courseId: string, unitId: string, isOpen: boolean): Promise<boolean> {
    if (preview()) return isOpen;
    const data = await booksCall<{ isOpen: boolean }>('set-unit-open', {
      method: 'POST',
      body: { courseId, unitId, isOpen },
    });
    return data.isOpen;
  },

  async setHidden(setId: string, hidden: boolean): Promise<void> {
    if (preview()) return;
    await teacherCall('toggle-set-hidden', { method: 'POST', body: { setId, hidden } });
  },

  async detachBook(bookId: string, courseId: string): Promise<void> {
    if (preview()) return;
    await booksCall('detach-from-course', { method: 'POST', body: { bookId, courseId } });
  },
};
