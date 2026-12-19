/**
 * Уведомления учителя (plan/new/web_redesign.md, WebUI 11): api/teacher.js
 * teacher-notifications (за 30 дней) и teacher-notifications-seen. Значок в меню слушает
 * onNotificationsChanged — страница уведомлений сообщает, что всё просмотрено.
 */
import { callTeacherApi } from '@/services/neon/core';
import type { TeacherNotification } from '@/services/teacherNotifications';
import { WebApiError, classifyStatus } from '../api';
import { previewMode } from '../preview';

export type NotificationsList = { notifications: TeacherNotification[]; unseen: number };

const listeners = new Set<() => void>();
export function onNotificationsChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function preview() {
  return previewMode() === 'teacher' && __DEV__
    ? (require('./previewNotifications')
        .PreviewNotifications as typeof import('./previewNotifications').PreviewNotifications)
    : null;
}

export const NotificationsData = {
  async list(): Promise<NotificationsList> {
    const fake = preview();
    if (fake) return fake.list();
    const res = await callTeacherApi<NotificationsList>('teacher-notifications');
    if (!res.ok) throw new WebApiError(classifyStatus(res.status), res.status, res.error);
    return { notifications: res.data.notifications ?? [], unseen: res.data.unseen ?? 0 };
  },

  async markSeen(): Promise<void> {
    const fake = preview();
    if (fake) fake.markSeen();
    else await callTeacherApi('teacher-notifications-seen', { method: 'POST' });
    listeners.forEach((fn) => fn());
  },
};
