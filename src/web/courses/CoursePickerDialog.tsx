/**
 * «В какой курс?» (plan/new/web_redesign.md, WebUI 7–8): один курс из своих, с цветом курса.
 * Пришли из курса — он выбран заранее.
 */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/common/Text';
import { ConfirmDialog } from '../ui/dialogs';
import { CheckRow, CourseIcon } from '../ui/kit';
import { useCourses } from '../data/CoursesContext';
import { courseColor } from '../theme';

export function CoursePickerDialog({
  visible,
  title,
  message,
  confirmText,
  initialCourseId,
  busy,
  onConfirm,
  onClose,
}: {
  visible: boolean;
  title: string;
  message?: string;
  confirmText: string;
  initialCourseId: string | null;
  busy?: boolean;
  onConfirm: (courseId: string) => void;
  onClose: () => void;
}) {
  const { courses } = useCourses();
  const [picked, setPicked] = useState<string | null>(initialCourseId);
  useEffect(() => {
    if (visible) setPicked(initialCourseId ?? courses?.[0]?.id ?? null);
  }, [visible, initialCourseId, courses]);

  return (
    <ConfirmDialog
      visible={visible}
      title={title}
      message={message}
      confirmText={confirmText}
      busy={busy}
      onConfirm={() => picked && onConfirm(picked)}
      onClose={onClose}
    >
      {courses && courses.length > 0 ? (
        <View role="radiogroup" style={{ marginHorizontal: -16 }}>
          {courses.map((c, i) => (
            <CheckRow
              key={c.id}
              radio
              checked={picked === c.id}
              onToggle={() => setPicked(c.id)}
              title={c.title}
              leading={<CourseIcon color={courseColor(i)} />}
            />
          ))}
        </View>
      ) : (
        <Text variant="bodySmall" color="secondary">
          Сначала создайте курс на странице «Обзор».
        </Text>
      )}
    </ConfirmDialog>
  );
}
