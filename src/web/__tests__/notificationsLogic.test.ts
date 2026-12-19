import { describe, expect, it } from '@jest/globals';
import {
  badgeText,
  latestForHome,
  notificationKind,
  webPathForLink,
} from '../notifications/notificationsLogic';

const n = (id: string, seen: boolean) => ({
  id,
  type: 'teacher_lesson_soon',
  title: id,
  body: '',
  link: null,
  createdAt: '2026-12-19T10:00:00Z',
  seen,
  pushed: true,
});

describe('notificationsLogic', () => {
  it('ссылки пушей → страницы кабинета', () => {
    expect(webPathForLink('flashly://lesson-prep/c1')).toBe('/courses/c1/prep');
    expect(webPathForLink('flashly://teacher/c1')).toBe('/courses/c1?tab=progress');
    expect(webPathForLink('flashly://teacher/c1/students')).toBe('/courses/c1?tab=students');
    expect(webPathForLink('flashly://teacher-homework/c1/h1')).toBe('/courses/c1/homework/h1');
    expect(webPathForLink('flashly://teacher-student/c1/s1?from=push')).toBe(
      '/courses/c1/students/s1'
    );
    expect(webPathForLink('flashly://teacher-notifications')).toBe('/notifications');
    expect(webPathForLink('https://example.com')).toBeNull();
    expect(webPathForLink(null)).toBeNull();
  });

  it('вид по типу', () => {
    expect(notificationKind('teacher_homework_done')).toBe('homework');
    expect(notificationKind('teacher_lesson_soon')).toBe('lesson');
    expect(notificationKind('teacher_week_summary')).toBe('week');
    expect(notificationKind('teacher_inactive')).toBe('students');
    expect(notificationKind('streak_risk')).toBe('other');
  });

  it('«Новое от учеников»: непросмотренные, иначе последние', () => {
    expect(latestForHome([n('a', true), n('b', false), n('c', false)]).map((x) => x.id)).toEqual([
      'b',
      'c',
    ]);
    expect(latestForHome([n('a', true), n('b', true), n('c', true), n('d', true)])).toHaveLength(3);
  });

  it('значок меню', () => {
    expect(badgeText(0)).toBeNull();
    expect(badgeText(7)).toBe('7');
    expect(badgeText(140)).toBe('99+');
  });
});
