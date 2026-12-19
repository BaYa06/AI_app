/**
 * Библиотека в кабинете (plan/new/web_redesign.md, WebUI 7–8): каталог Flashly (предмет → подборка →
 * набор), учебники и добавление в курс. Сервер тот же, что у телефона: api/library.js
 * (catalog, subject, collection, search, import, import-collection) и api/books.js (book-detail,
 * attach-to-courses). Бросает только WebApiError.
 */
import { apiFetch } from '@/services/api/client';
import type { BookDetail } from '@/types/books';
import type {
  CatalogCollectionResponse,
  CatalogResponse,
  CatalogSearchResponse,
  CatalogSubjectResponse,
  ImportCollectionResponse,
} from '@/types/library';
import { WebApiError, classifyStatus } from '../api';
import { previewMode } from '../preview';
import { booksCall } from './materials';

function preview() {
  return previewMode() === 'teacher' && __DEV__
    ? (require('./previewLibrary')
        .PreviewLibrary as typeof import('./previewLibrary').PreviewLibrary)
    : null;
}

async function libraryCall<T>(
  params: Record<string, string>,
  opts: { method?: 'GET' | 'POST'; body?: Record<string, unknown> } = {}
): Promise<T> {
  const method = opts.method ?? 'GET';
  const res = await apiFetch<T>('library', {
    method,
    query: params,
    body: method === 'POST' ? opts.body || {} : undefined,
  });
  if (res.ok) return res.json;
  if (!res.response) throw new WebApiError('network');
  const err = new WebApiError(classifyStatus(res.status), res.status, res.json?.error);
  if (res.json && typeof res.json === 'object') err.details = res.json;
  throw err;
}

export const LibraryData = {
  async catalog(): Promise<CatalogResponse> {
    const fake = preview();
    if (fake) return fake.catalog();
    return libraryCall<CatalogResponse>({ action: 'catalog' });
  },

  async subject(slug: string): Promise<CatalogSubjectResponse> {
    const fake = preview();
    if (fake) return fake.subject(slug);
    return libraryCall<CatalogSubjectResponse>({ action: 'subject', subject: slug });
  },

  async collection(id: string): Promise<CatalogCollectionResponse> {
    const fake = preview();
    if (fake) return fake.collection(id);
    return libraryCall<CatalogCollectionResponse>({ action: 'collection', id });
  },

  async search(q: string): Promise<CatalogSearchResponse> {
    const fake = preview();
    if (fake) return fake.search(q);
    return libraryCall<CatalogSearchResponse>({ action: 'search', q });
  },

  /** Один набор библиотеки — в курс. Уже лежит в этом курсе — false (не ошибка) */
  async importSet(librarySetId: string, courseId: string): Promise<boolean> {
    if (preview()) return true;
    try {
      await libraryCall({ action: 'import' }, { method: 'POST', body: { librarySetId, courseId } });
      return true;
    } catch (e) {
      if (e instanceof WebApiError && e.serverError === 'Set already imported') return false;
      throw e;
    }
  },

  async importCollection(
    collectionId: string,
    courseId: string
  ): Promise<ImportCollectionResponse> {
    if (preview()) return { courseId, imported: [], skipped: 0 };
    return libraryCall<ImportCollectionResponse>(
      { action: 'import-collection' },
      { method: 'POST', body: { collectionId, courseId } }
    );
  },

  async book(bookId: string): Promise<BookDetail> {
    const fake = preview();
    if (fake) return fake.book(bookId);
    return booksCall<BookDetail>('book-detail', { params: { bookId } });
  },

  async attachBook(
    bookId: string,
    courseIds: string[]
  ): Promise<{ attachedCourseIds: string[]; alreadyAttachedCourseIds: string[] }> {
    if (preview()) return { attachedCourseIds: courseIds, alreadyAttachedCourseIds: [] };
    return booksCall('attach-to-courses', { method: 'POST', body: { bookId, courseIds } });
  },
};

/** Почему учебник не подключили — те же тексты, что в телефоне (BookDetailScreen) */
export function describeAttachError(e: unknown): string {
  if (e instanceof WebApiError) {
    if (e.serverError === 'org_seats_full') {
      const need = Number(e.details?.need) || 0;
      const free = Number(e.details?.free) || 0;
      return `Не хватает мест учебного центра: нужно ${need}, свободно ${free}. Скажите менеджеру центра.`;
    }
    if (e.serverError === 'other_org') return 'В курсе уже есть книги другого учебного центра.';
    if (e.status === 403) return 'Можно подключать только к своим курсам.';
  }
  return 'Не удалось подключить. Проверьте интернет и попробуйте ещё раз.';
}
