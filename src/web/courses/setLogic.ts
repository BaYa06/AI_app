/**
 * Страница набора (plan/new/web_redesign.md, WebUI 9) — чистая логика без react-native: строки
 * loadSets/loadCardsBySet → наши типы, сводка «кто учит», подписи.
 */
import { pluralize } from '@/utils';

export type SetInfo = {
  id: string;
  title: string;
  courseId: string | null;
  hidden: boolean;
  languageFrom: string | null;
  languageTo: string | null;
  /** «subject» — предмет (термин / определение), иначе язык (слово / перевод) */
  kind: 'language' | 'subject';
};

export type SetCard = {
  id: string;
  front: string;
  back: string;
  example: string | null;
  /** Ключ фото в R2 (p/<uuid>.jpg) или старый полный адрес */
  image: string | null;
  backImage: string | null;
};

export type SetStudentStatus = 'completed' | 'started' | 'not_opened';
export type SetStudent = {
  id: string;
  name: string;
  avatarKey: string | null;
  status: SetStudentStatus;
};

export type HardCard = { cardId: string; front: string; back: string; attempts: number };

export type SetInfoRow = {
  id: string;
  course_id: string | null;
  title: string | null;
  is_hidden_from_students: boolean | null;
  language_from?: string | null;
  language_to?: string | null;
  kind?: string | null;
};

export type CardRow = {
  id: string;
  front: string | null;
  back: string | null;
  example: string | null;
  image_url: string | null;
  back_image_url: string | null;
};

export function toSetInfo(row: SetInfoRow): SetInfo {
  return {
    id: row.id,
    title: row.title || 'Без названия',
    courseId: row.course_id,
    hidden: !!row.is_hidden_from_students,
    languageFrom: row.language_from || null,
    languageTo: row.language_to || null,
    kind: row.kind === 'subject' ? 'subject' : 'language',
  };
}

export function toSetCard(row: CardRow): SetCard {
  return {
    id: row.id,
    front: row.front || '',
    back: row.back || '',
    example: row.example || null,
    image: row.image_url || null,
    backImage: row.back_image_url || null,
  };
}

/** Подписи столбцов: у языка «Слово / Перевод», у предмета «Термин / Определение» */
export function sideLabels(kind: SetInfo['kind']): { front: string; back: string } {
  return kind === 'subject'
    ? { front: 'Термин', back: 'Определение' }
    : { front: 'Слово', back: 'Перевод' };
}

export type StudentsSummary = {
  completed: number;
  started: number;
  notOpened: SetStudent[];
  total: number;
};

export function summarizeStudents(students: SetStudent[]): StudentsSummary {
  return {
    completed: students.filter((s) => s.status === 'completed').length,
    started: students.filter((s) => s.status === 'started').length,
    notOpened: students.filter((s) => s.status === 'not_opened'),
    total: students.length,
  };
}

export const studentsLabel = (n: number) => `${n} ${pluralize(n, 'ученик', 'ученика', 'учеников')}`;

/** Итог «Напомнить»: сколько получили пуш и сколько пропущено (напоминали сегодня) */
export function remindResultText(sent: number, skipped: number): string {
  if (sent === 0 && skipped > 0) return 'Им уже напоминали за последние сутки';
  const head = sent > 0 ? `Напомнили: ${studentsLabel(sent)}` : 'Напоминание отправлено';
  return skipped > 0 ? `${head}. ${skipped} — уже напоминали сегодня` : head;
}

/** Стоит ли сохранять правку ячейки: изменилась; пример можно стереть, слово и перевод — нет */
export function cardChanged(card: SetCard, field: 'front' | 'back' | 'example', value: string) {
  const next = value.trim();
  const prev = (card[field] ?? '').trim();
  if (next === prev) return false;
  // Слово и перевод пустыми не сохраняем: карточка без стороны бесполезна
  if ((field === 'front' || field === 'back') && next === '') return false;
  return true;
}
