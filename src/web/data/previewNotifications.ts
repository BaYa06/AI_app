/** Уведомления для ?preview=teacher (только dev) */
import type { TeacherNotification } from '@/services/teacherNotifications';

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
let seen = false;

const ITEMS: Omit<TeacherNotification, 'seen'>[] = [
  {
    id: 'n1',
    type: 'teacher_lesson_soon',
    title: 'Урок через 2 часа — A2 · вечерняя группа',
    body: '5 трудных слов для разминки, 3 ученика не открывали Module 5',
    link: 'flashly://lesson-prep/c1',
    createdAt: ago(40),
    pushed: true,
  },
  {
    id: 'n2',
    type: 'teacher_homework_done',
    title: 'Задание «Unit 4» сдали 18 из 22',
    body: 'Средний балл 84%. Не сдали: Тимур, Алина, Мирлан, Камила',
    link: 'flashly://teacher-homework/c1/hw1',
    createdAt: ago(180),
    pushed: true,
  },
  {
    id: 'n3',
    type: 'teacher_inactive',
    title: 'Данияр не занимался 6 дней',
    body: 'Напомните ему повторить слова',
    link: 'flashly://teacher-student/c1/s0-5',
    createdAt: ago(60 * 26),
    pushed: false,
  },
  {
    id: 'n4',
    type: 'teacher_week_summary',
    title: 'Итоги недели: B1 Intermediate',
    body: 'Занимались 14 из 18, выучено 312 слов',
    link: 'flashly://teacher/c2',
    createdAt: ago(60 * 24 * 3),
    pushed: true,
  },
];

export const PreviewNotifications = {
  list: async () => {
    const notifications = ITEMS.map((n, i) => ({ ...n, seen: seen || i >= 2 }));
    return { notifications, unseen: notifications.filter((n) => !n.seen).length };
  },
  markSeen: () => {
    seen = true;
  },
};
