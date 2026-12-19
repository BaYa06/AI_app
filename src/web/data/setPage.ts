/**
 * Страница набора (plan/new/web_redesign.md, WebUI 9). Сервер тот же, что у телефона:
 * api/data.js — loadSets, loadCardsBySet, createCard, updateCard, deleteCard (правит только
 * владелец набора, вход кабинета подходит); фото — photoUploadUrl, как у картинок тестов;
 * api/teacher.js — course-set-students, set-hard-cards, remind-review { studentIds }.
 * Бросает только WebApiError.
 */
import { callDataApi, callTeacherApi, NetworkLoadError } from '@/services/neon/core';
import { generateId } from '@/utils';
import { WebApiError, classifyStatus } from '../api';
import { previewMode } from '../preview';
import {
  toSetCard,
  toSetInfo,
  type CardRow,
  type HardCard,
  type SetCard,
  type SetInfo,
  type SetInfoRow,
  type SetStudent,
} from '../courses/setLogic';

function preview() {
  return previewMode() === 'teacher' && __DEV__
    ? (require('./previewSet').PreviewSet as typeof import('./previewSet').PreviewSet)
    : null;
}

async function data<T>(action: string, params: Record<string, unknown>, method: 'GET' | 'POST') {
  try {
    const res = await callDataApi<T>(action, params, method, true);
    if (res === null) throw new WebApiError('network');
    return res;
  } catch (e) {
    if (e instanceof WebApiError) throw e;
    const status = e instanceof NetworkLoadError ? e.status : 0;
    throw new WebApiError(classifyStatus(status), status);
  }
}

async function teacher<T>(
  action: string,
  opts: { method?: 'GET' | 'POST'; body?: Record<string, unknown>; params?: Record<string, string> }
): Promise<T> {
  const result = await callTeacherApi<T>(action, opts);
  if (result.ok) return result.data;
  throw new WebApiError(
    classifyStatus(result.status),
    result.status,
    result.reason ?? result.error
  );
}

export type CardPatch = { frontText?: string; backText?: string; example?: string } & {
  frontImage?: string;
  removeImage?: boolean;
};

export const SetData = {
  async info(setId: string): Promise<SetInfo> {
    const fake = preview();
    if (fake) return fake.info(setId);
    const rows = await data<SetInfoRow[]>('loadSets', {}, 'GET');
    const row = rows.find((r) => r.id === setId);
    if (!row) throw new WebApiError('not_found', 404);
    return toSetInfo(row);
  },

  async cards(setId: string): Promise<SetCard[]> {
    const fake = preview();
    if (fake) return fake.cards(setId);
    const rows = await data<CardRow[]>('loadCardsBySet', { setId }, 'GET');
    return rows.map(toSetCard);
  },

  async students(courseId: string, setId: string): Promise<SetStudent[]> {
    const fake = preview();
    if (fake) return fake.students();
    const res = await teacher<{ students: SetStudent[] }>('course-set-students', {
      params: { courseId, setId },
    });
    return res.students;
  },

  async hard(courseId: string, setId: string): Promise<HardCard[]> {
    const fake = preview();
    if (fake) return fake.hard(setId);
    const res = await teacher<{ cards: HardCard[] }>('set-hard-cards', {
      params: { courseId, setId },
    });
    return res.cards;
  },

  async update(cardId: string, patch: CardPatch): Promise<void> {
    if (preview()) return;
    await data('updateCard', { cardId, data: patch }, 'POST');
  },

  async create(setId: string, frontText: string, backText: string): Promise<SetCard> {
    const id = generateId();
    if (!preview()) {
      await data('createCard', { card: { id, setId, frontText, backText } }, 'POST');
    }
    return { id, front: frontText, back: backText, example: null, image: null, backImage: null };
  },

  async remove(cardId: string): Promise<void> {
    if (preview()) return;
    await data('deleteCard', { cardId }, 'POST');
  },

  /** Фото карточки: сжатие в браузере (800 px, JPEG) → R2, вернёт ключ p/<uuid>.jpg */
  async uploadPhoto(file: File): Promise<string> {
    if (preview()) return URL.createObjectURL(file);
    const { compressPhotoFile, discardLocalPhoto } = await import('@/utils/photoPicker.web');
    const { uploadPhoto } = await import('@/services/photos');
    let picked: { uri: string };
    try {
      picked = await compressPhotoFile(file);
    } catch {
      throw Object.assign(new Error('decode'), { reason: 'decode' });
    }
    try {
      return await uploadPhoto(picked.uri);
    } finally {
      discardLocalPhoto(picked.uri).catch(() => undefined);
    }
  },

  /** Напомнить выбранным ученикам (каждому не чаще раза в 20 ч) */
  async remind(courseId: string, studentIds: string[]): Promise<{ sent: number; skipped: number }> {
    if (preview()) return { sent: studentIds.length, skipped: 0 };
    const res = await teacher<{ sent: number; skipped?: number }>('remind-review', {
      method: 'POST',
      body: { courseId, studentIds },
    });
    return { sent: res.sent, skipped: res.skipped ?? 0 };
  },
};
