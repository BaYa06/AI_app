/**
 * Уведомления учителя в кабинете (plan/new/web_redesign.md, WebUI 11) — чистая логика: куда на
 * сайте ведёт ссылка уведомления (те же flashly://, что в пушах; разбор — teacherLinkTarget
 * телефона), вид записи по типу, «Новое от учеников» для обзора.
 */
import { teacherLinkTarget, type TeacherNotification } from '@/services/teacherNotifications';

/** Ссылка пуша → адрес страницы кабинета; не наша или неизвестная — null */
export function webPathForLink(link: string | null | undefined): string | null {
  const t = teacherLinkTarget(link, { lessonPrep: true, insights: true });
  if (!t) return null;
  const enc = encodeURIComponent;
  switch (t.screen) {
    case 'TeacherLessonPrep':
      return `/courses/${enc(t.params.courseId)}/prep`;
    case 'TeacherCourseStats':
      return `/courses/${enc(t.params.courseId)}?tab=progress`;
    case 'TeacherStudents':
      return `/courses/${enc(t.params.courseId)}?tab=students`;
    case 'TeacherHomework':
      return `/courses/${enc(t.params.courseId)}/homework/${enc(t.params.homeworkId)}`;
    case 'StudentDetail':
      return `/courses/${enc(t.params.courseId)}/students/${enc(t.params.studentId)}`;
    case 'TeacherNotifications':
      return '/notifications';
    default:
      return null;
  }
}

export type NotificationKind = 'lesson' | 'homework' | 'week' | 'students' | 'other';

/** Вид по типу записи push_log: от него иконка и цвет квадрата */
export function notificationKind(type: string): NotificationKind {
  if (type.includes('homework')) return 'homework';
  if (type.includes('lesson') || type === 'class_prep') return 'lesson';
  if (type.includes('week') || type.includes('summary')) return 'week';
  if (type.startsWith('teacher_')) return 'students';
  return 'other';
}

/** «Новое от учеников» на обзоре: непросмотренные сверху, не больше limit */
export function latestForHome(list: TeacherNotification[], limit = 3): TeacherNotification[] {
  const unseen = list.filter((n) => !n.seen);
  return (unseen.length > 0 ? unseen : list).slice(0, limit);
}

/** Число на значке меню: 99+ не растягивает пункт */
export function badgeText(unseen: number): string | null {
  if (unseen <= 0) return null;
  return unseen > 99 ? '99+' : String(unseen);
}
