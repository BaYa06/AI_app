/**
 * Подготовка к уроку в кабинете (plan/new/web_redesign.md, WebUI 11). Расчёт — тот же, что у
 * телефона (services/lessonPrep: loadLessonPrep — готовность по текущему заданию, без него — по
 * последнему набору; трудные слова группы), запросы — веб-обёртки. Ошибка одной части не роняет
 * страницу: та часть просто пустая.
 */
import { callTeacherApi } from '@/services/neon/core';
import { loadLessonPrep, type LessonPrepData, type PrepSetRow } from '@/services/lessonPrep';
import { getNextLesson } from '@/utils/nextLesson';
import { currentHomework } from '@/components/teacher/teacherHomework';
import { previewMode } from '../preview';
import { TeacherData } from './teacher';
import { HomeworkData } from './homework';
import { SetData } from './setPage';

export type PrepPageData = LessonPrepData & { lessonLabel: string | null };

const isPreview = () => previewMode() === 'teacher' && __DEV__;
const orNull = <T>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

async function setStats(courseId: string): Promise<PrepSetRow[]> {
  if (isPreview()) {
    return [{ setId: 'own1', title: 'Module 6 — Safety (свои слова)', totalCards: 12 }];
  }
  const res = await callTeacherApi<{ sets: PrepSetRow[] }>('course-set-stats', {
    params: { courseId },
  });
  return res.ok ? res.data.sets : [];
}

export async function loadPrepPage(courseId: string): Promise<PrepPageData> {
  const preview = isPreview();
  const [data, schedule] = await Promise.all([
    loadLessonPrep(
      courseId,
      {
        loadCourseHardCards: (id) => orNull(TeacherData.hardCards(id)),
        loadCourseHomework: (id) =>
          preview ? Promise.resolve(null) : orNull(HomeworkData.list(id)),
        loadHomeworkStatus: (id) => orNull(HomeworkData.status(id)),
        loadCourseSetStats: setStats,
        loadCourseSetStudents: (id, setId) => orNull(SetData.students(id, setId)),
      },
      { homeworkEnabled: true, pickCurrent: (list) => currentHomework(list) }
    ),
    orNull(TeacherData.schedule(courseId)),
  ]);
  return { ...data, lessonLabel: schedule ? (getNextLesson(schedule)?.label ?? null) : null };
}
