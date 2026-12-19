/**
 * Прогресс курса (plan/new/web_redesign.md, WebUI 10): api/teacher.js?action=course-progress-matrix.
 * Бросает только WebApiError.
 */
import { callTeacherApi } from '@/services/neon/core';
import { WebApiError, classifyStatus } from '../api';
import { previewMode } from '../preview';
import type { ProgressMatrix } from '../courses/progressLogic';

function preview() {
  return previewMode() === 'teacher' && __DEV__
    ? (require('./previewProgress')
        .PreviewProgress as typeof import('./previewProgress').PreviewProgress)
    : null;
}

export const ProgressData = {
  async matrix(courseId: string): Promise<ProgressMatrix> {
    const fake = preview();
    if (fake) return fake.matrix(courseId);
    const res = await callTeacherApi<ProgressMatrix & { ok: true }>('course-progress-matrix', {
      params: { courseId },
    });
    if (!res.ok) throw new WebApiError(classifyStatus(res.status), res.status, res.error);
    return { sets: res.data.sets, students: res.data.students, cells: res.data.cells };
  },
};
