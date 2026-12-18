/**
 * Тесты с пропусками в веб-кабинете (plan/new/test_builder.md, этап 3): тонкая обёртка над
 * api/teacher.js (worksheet-*). Любая ошибка — WebApiError; reason сервера — в serverError.
 */
import { callTeacherApi } from '@/services/neon/core';
import { getAccessToken } from '@/services/auth/session';
import { rawApiFetch } from '@/services/api/client';
import { WebApiError, classifyStatus } from '../api';
import { downloadBase64 } from './homework';
import { previewMode } from '../preview';
import type { Content, Exercise, Lang, MarkupError, ValidationError } from '../worksheet/model';
import type { ExtractResult } from '../worksheet/photoLogic';

type CallOpts = {
  method?: 'GET' | 'POST';
  body?: Record<string, unknown>;
  params?: Record<string, string>;
};

async function call<T>(action: string, opts: CallOpts = {}): Promise<T> {
  const res = await callTeacherApi<T>(action, opts);
  if (res.ok) return res.data;
  throw new WebApiError(classifyStatus(res.status), res.status, res.reason || res.error);
}

/** Запрос к api/ai (ИИ живёт там, а не в teacher.js): ошибка — WebApiError с error сервера */
async function callAi<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new WebApiError('unauthorized', 401);
  let res: Response;
  try {
    res = await rawApiFetch(`ai?fn=${fn}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body,
    });
  } catch {
    throw new WebApiError('network', 0);
  }
  let data: T & { error?: string } = {} as T & { error?: string };
  try {
    data = await res.json();
  } catch {
    // тело не JSON — ошибка ниже
  }
  if (!res.ok) throw new WebApiError(classifyStatus(res.status), res.status, data.error);
  return data;
}

/** Вымышленные тесты для предпросмотра без сервера (только dev, `?preview=teacher`) */
function preview(): typeof import('./previewWorksheets').PreviewWorksheets | null {
  if (previewMode() !== 'teacher' || !__DEV__) return null;
  return require('./previewWorksheets').PreviewWorksheets;
}

/** 409 «тест изменён в другой вкладке» / «итоги изменились» */
export function isConflict(error: unknown): boolean {
  return error instanceof WebApiError && error.status === 409;
}

export type IssueMode = 'homework' | 'live';
export type IssueStatus = 'running' | 'overdue' | 'closed' | 'canceled';
export type Reveal = 'full' | 'score' | 'none';

export type WorksheetSummary = {
  lang: Lang | null;
  variants: number;
  exercises: number;
  items: number;
  gaps: number;
  write: number;
  choice: number;
  /** Предложений «Собери» (Tests 30); в старых сводках поля нет */
  order?: number;
};

/** Одна выдача теста (homework kind = 'worksheet') */
export type WorksheetIssue = {
  homeworkId: string;
  /** Кому выдан (Tests 24): тест выдают разным группам */
  courseId: string | null;
  courseTitle: string | null;
  mode: IssueMode;
  status: IssueStatus;
  dueAt: string;
  issuedAt: string;
  assigned: number;
  submitted: number;
  avgScore: number | null;
};

export type WorksheetRow = {
  id: string;
  title: string;
  /** Курс, где тест создан; null — тест без курса («Мои тесты», Tests 24) */
  courseId: string | null;
  courseTitle: string | null;
  tags: string[];
  summary: WorksheetSummary | null;
  source: 'manual' | 'paste' | 'photo';
  createdAt: string;
  updatedAt: string;
  /** Последняя неотменённая выдача (в курсе списка, если он задан); null — черновик */
  issue: WorksheetIssue | null;
  /** Последняя выдача в каждом курсе, свежие первыми */
  groups: WorksheetIssue[];
};

export type Worksheet = {
  id: string;
  courseId: string | null;
  title: string;
  tags: string[];
  content: Content;
  version: number;
  source: string;
  createdAt: string;
  updatedAt: string;
  errors: ValidationError[];
  issues?: WorksheetIssue[];
  /** Адрес файлов R2 (worksheet-get): ссылка на аудио = mediaBaseUrl + '/' + ключ (Tests 61) */
  mediaBaseUrl?: string | null;
};

/** Готовое аудио после загрузки или озвучки (Tests 61) */
export type AudioTicket = { key: string; publicUrl: string | null };
export type TtsResult = AudioTicket & {
  durationSec: number;
  voices: Record<string, string>;
  chars: number;
  usage: { used: number; limit: number; resetAt: string };
};

export type AssignInput = {
  worksheetId: string;
  mode: IssueMode;
  dueAt?: string;
  timeLimitMin: number | null;
  variants: string;
  reveal: Reveal;
  retake: boolean;
  exitControl: boolean;
  /** Выход из приложения завершает тест (Tests 28): только на уроке */
  exitLock?: boolean;
  /** null — все ученики курса; только при одной группе */
  userIds: string[] | null;
  /** Кому выдать, если групп нет: курс (по умолчанию — курс теста) */
  courseId?: string;
  /** Несколько групп сразу (Tests 26): у каждой свои срок и вариант поверх общих настроек */
  groups?: AssignGroup[];
};

/** «Сравнить группы» (Tests 27): последняя выдача теста в каждой группе */
export type CompareGroup = {
  homeworkId: string;
  courseId: string;
  courseTitle: string;
  mode: IssueMode;
  status: IssueStatus;
  dueAt: string;
  issuedAt: string;
  assigned: number;
  submitted: number;
  avgScore: number | null;
};
export type CompareCell = { errorPct: number; total: number; topWrong: string | null } | null;
export type CompareGap = {
  gapId: string;
  variant: string;
  number: number;
  sentence: string;
  answer: string;
  /** Вид вопроса (Tests 33): пропуск или предложение-сборка; в старом ответе сервера поля нет */
  unit?: 'write' | 'choice' | 'order';
  /** Утверждение «Верно / неверно» (Tests 45) */
  tf?: boolean;
  /** homeworkId → доля ошибок; null — мало сданных работ; нет ключа — пропуска в той выдаче нет */
  perGroup: Record<string, CompareCell>;
  kind: 'everywhere' | 'one' | null;
  hardIn: string | null;
  maxPct: number;
};
export type WorksheetCompare = {
  worksheet: { id: string; title: string };
  groups: CompareGroup[];
  gaps: CompareGap[];
};

export type AssignGroup = { courseId: string; dueAt?: string; variants?: string };
export type AssignedIssue = { id: string; courseId: string; mode: IssueMode; dueAt: string };

export type StudentStatus = 'not_started' | 'writing' | 'submitted';

export type ResultStudent = {
  userId: string;
  name: string;
  /** Своя аватарка ученика (plan/new/avatar.md); старый сервер не отдаёт */
  avatarKey?: string | null;
  status: StudentStatus;
  variant: string | null;
  filled: number;
  total: number | null;
  score: number | null;
  points: number | null;
  startedAt: string | null;
  deadlineAt: string | null;
  submittedAt: string | null;
  minutes: number | null;
  awayCount: number;
  /** Скриншотов теста и разбора (Tests 88); старый сервер не присылает */
  captures?: number;
  away: boolean;
  /** Тест закончился из-за выхода из приложения (Tests 28, «выход завершает тест») */
  exitEnded?: boolean;
};

/** Ответ для «засчитать всем»: текст, номер варианта или слова сборки по порядку */
export type AcceptValue = string | number | string[];

export type ResultGap = {
  gapId: string;
  variant: string;
  number: number;
  exercise: number;
  item: number;
  /** 'order' — предложение-сборка (Tests 31): gapId — id предложения, answer — порядок строкой,
   *  sentence — перевод, half — «частично» */
  kind: 'write' | 'choice' | 'order';
  /** Утверждение «Верно / неверно» (Tests 45): «утверждение N» */
  tf?: boolean;
  answer: string;
  sentence: string;
  /** Ключ картинки вопроса (Tests 71) */
  image?: string;
  accepted: string[];
  total: number;
  correct: number;
  half: number;
  wrong: number;
  none: number;
  errorPct: number;
  /** value — что передать в accept: текст («пишет»), номер варианта («выбор») или слова («сборка») */
  topWrong: { text: string; count: number; value: AcceptValue } | null;
};

export type WorksheetResults = {
  issue: {
    homeworkId: string;
    worksheetId: string | null;
    title: string;
    lang: Lang | null;
    mode: IssueMode;
    status: IssueStatus;
    dueAt: string;
    issuedAt: string;
    timeLimitMin: number | null;
    closedAt: string | null;
    /** Код входа на уроке (Tests 80), пока урок идёт; старый сервер не присылает */
    liveCode?: string | null;
    settings: Record<string, unknown>;
  };
  totals: {
    assigned: number;
    submitted: number;
    writing: number;
    notStarted: number;
    avgScore: number | null;
  };
  students: ResultStudent[];
  gaps: ResultGap[];
  /** Аудио «На уроке включаю сам» (Tests 63); старый сервер не присылает */
  liveAudio?: LiveAudio[];
  mediaBaseUrl?: string | null;
};

export type LiveAudio = {
  key: string;
  durationSec: number;
  /** Номер упражнения (1…) и название */
  exercise: number;
  title: string;
  variants: string[];
};

export type AttemptGap = {
  gapId: string;
  number: number;
  exercise: number;
  item: number;
  kind: 'write' | 'choice' | 'order';
  tf?: boolean;
  sentence: string;
  /** Ключ картинки вопроса (Tests 71) */
  image?: string;
  answer: string;
  given: string | null;
  /** 'partial' — сборка, часть слов на местах (Tests 31) */
  verdict: 'correct' | 'half' | 'partial' | 'wrong' | 'none';
  accepted: boolean;
  points: number;
};

/** Сколько раз ученик слушал аудио задания (Tests 64); plays — сколько было можно */
export type AttemptListen = {
  exercise: number;
  title: string;
  played: number;
  plays: 1 | 2 | null;
};

export type Attempt = {
  /** Старый сервер не присылает */
  listens?: AttemptListen[];
  status: StudentStatus;
  variant: string;
  startedAt: string;
  submittedAt: string | null;
  score: number | null;
  points: number;
  maxPoints: number;
  awayCount: number;
  captures?: number;
  gaps: AttemptGap[];
};

export type AcceptPlan = {
  applied: boolean;
  affected: number;
  changes: { userId: string; oldScore: number; score: number }[];
};

export const WorksheetData = {
  async list(courseId?: string): Promise<WorksheetRow[]> {
    const fake = preview();
    if (fake) return fake.list(courseId);
    const data = await call<{ worksheets: WorksheetRow[] }>('worksheet-list', {
      params: courseId ? { courseId } : {},
    });
    return data.worksheets ?? [];
  },

  async get(id: string): Promise<Worksheet> {
    const fake = preview();
    if (fake) return fake.get(id);
    const data = await call<{ worksheet: Worksheet }>('worksheet-get', { params: { id } });
    return data.worksheet;
  },

  create(input: {
    courseId: string | null;
    title: string;
    tags?: string[];
    lang: Lang;
    markup?: string | null;
    exercises?: Exercise[];
    source?: 'manual' | 'paste' | 'photo';
  }): Promise<{ worksheet: Worksheet; markupErrors: MarkupError[] }> {
    const fake = preview();
    if (fake) return fake.create(input);
    return call('worksheet-create', { method: 'POST', body: { ...input } });
  },

  /**
   * Тест из фото (Tests 21): страницы листа → упражнения с ответами ИИ и список «Проверь».
   * Через api/ai (ИИ живёт там); занимает 10–60 секунд. Ошибка — WebApiError с error сервера.
   */
  async extract(input: {
    lang: Lang;
    files: { mimeType: string; base64: string }[];
  }): Promise<ExtractResult> {
    const fake = preview();
    if (fake) return fake.extract(input.lang);
    const data = await callAi<Partial<ExtractResult>>('worksheet-extract', input);
    return {
      title: data.title ?? '',
      exercises: data.exercises ?? [],
      gaps: data.gaps ?? [],
      errors: data.errors ?? [],
      sheetAnswers: data.sheetAnswers ?? 0,
      usage: data.usage,
    };
  },

  /**
   * «Подобрать неверные (ИИ)» для пропуска с выбором (Tests 22): до 3 неверных форм того же слова.
   * sentence — предложение, пропуск — «___».
   */
  async distractors(input: {
    lang: Lang;
    sentence: string;
    answer: string;
    hint?: string;
    existing: string[];
  }): Promise<string[]> {
    const fake = preview();
    if (fake) return fake.distractors(input.answer);
    const data = await callAi<{ options?: string[] }>('worksheet-distractors', input);
    return data.options ?? [];
  },

  /**
   * «Подобрать (ИИ)» лишних слов (Tests 32): target 'bank' — до 4 для банка упражнения
   * (sentences — предложения с ответами в [скобках]), 'order' — до 2 плиток к сборке.
   */
  async bankWords(input: {
    lang: Lang;
    target: 'bank' | 'order';
    sentences: string[];
    answers: string[];
    existing: string[];
  }): Promise<string[]> {
    const fake = preview();
    if (fake) {
      const base = input.answers.find((a) => a.length > 2) ?? 'haben';
      const all = await fake.distractors(base);
      return all.slice(0, input.target === 'order' ? 2 : 4);
    }
    const data = await callAi<{ options?: string[] }>('worksheet-distractors', input);
    return data.options ?? [];
  },

  /**
   * Свой файл аудио (Tests 61): ссылка от сервера → браузер сам кладёт файл в R2. Тип и размер
   * подписаны — R2 не примет другой файл. Ошибка загрузки — WebApiError с serverError upload_failed.
   */
  async uploadAudio(
    worksheetId: string,
    file: Blob,
    contentType: 'audio/mpeg' | 'audio/mp4'
  ): Promise<AudioTicket> {
    const ticket = await call<AudioTicket & { uploadUrl: string }>('worksheet-audio-url', {
      method: 'POST',
      body: { worksheetId, contentType, size: file.size },
    });
    let res: Response;
    try {
      res = await fetch(ticket.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': contentType },
        body: file,
      });
    } catch {
      throw new WebApiError('network', 0, 'upload_failed');
    }
    if (!res.ok) throw new WebApiError(classifyStatus(res.status), res.status, 'upload_failed');
    return { key: ticket.key, publicUrl: ticket.publicUrl };
  },

  /**
   * Картинка вопроса (Tests 68): сжатие в браузере (800 px, JPEG) и тот же путь, что у фото
   * карточек (photoUploadUrl, лимит 300 в день) → ключ p/<uuid>.jpg. Ошибка — reason:
   * decode (браузер не открыл файл) или PhotoUploadError.reason.
   */
  async uploadImage(file: File): Promise<string> {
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

  /** Озвучить текст аудио (Tests 60): сервер сам кладёт MP3 в R2 */
  tts(input: {
    worksheetId: string;
    lang: Lang;
    text: string;
    voices?: Record<string, string>;
  }): Promise<TtsResult> {
    return callAi<TtsResult>('worksheet-tts', input);
  },

  save(input: {
    id: string;
    version: number;
    content: Content;
    title?: string;
    tags?: string[];
  }): Promise<{ version: number; updatedAt: string; errors: ValidationError[] }> {
    const fake = preview();
    if (fake) return fake.save(input);
    return call('worksheet-save', { method: 'POST', body: { ...input } });
  },

  async duplicate(id: string, courseId?: string): Promise<Worksheet> {
    const fake = preview();
    if (fake) return fake.duplicate(id);
    const data = await call<{ worksheet: Worksheet }>('worksheet-duplicate', {
      method: 'POST',
      body: courseId ? { id, courseId } : { id },
    });
    return data.worksheet;
  },

  async remove(id: string): Promise<void> {
    const fake = preview();
    if (fake) return fake.remove(id);
    await call('worksheet-delete', { method: 'POST', body: { id } });
  },

  copyVariant(
    id: string,
    version: number,
    from: string
  ): Promise<{ content: Content; version: number; variantId: string }> {
    const fake = preview();
    if (fake) return fake.copyVariant(id, version, from);
    return call('worksheet-copy-variant', { method: 'POST', body: { id, version, from } });
  },

  /** Выдать: одной группе или нескольким (groups) — по выдаче на группу */
  async assign(input: AssignInput): Promise<AssignedIssue[]> {
    const fake = preview();
    if (fake) return (await fake.assign(input)).homeworks;
    const data = await call<{ homework: AssignedIssue; homeworks?: AssignedIssue[] }>(
      'worksheet-assign',
      { method: 'POST', body: { ...input } }
    );
    return data.homeworks ?? [data.homework];
  },

  compare(id: string): Promise<WorksheetCompare> {
    const fake = preview();
    if (fake) return fake.compare(id);
    return call('worksheet-compare', { params: { id } });
  },

  results(homeworkId: string): Promise<WorksheetResults> {
    const fake = preview();
    if (fake) return fake.results(homeworkId);
    return call('worksheet-results', { params: { homeworkId } });
  },

  async attempt(homeworkId: string, studentId: string): Promise<Attempt | null> {
    const fake = preview();
    if (fake) return fake.attempt(homeworkId, studentId);
    const data = await call<{ attempt: Attempt | null }>('worksheet-attempt', {
      params: { homeworkId, studentId },
    });
    return data.attempt;
  },

  /** «Засчитать всем»: без apply — только расчёт, у кого изменится балл */
  accept(
    homeworkId: string,
    gapId: string,
    answer: AcceptValue,
    apply: boolean
  ): Promise<AcceptPlan> {
    const fake = preview();
    if (fake) return fake.accept(homeworkId, gapId, answer, apply);
    return call('worksheet-accept', {
      method: 'POST',
      body: { homeworkId, gapId, answer, apply },
    });
  },

  close(homeworkId: string): Promise<{ closedAt: string; submittedNow: number }> {
    const fake = preview();
    if (fake) return fake.close(homeworkId);
    return call('worksheet-close', { method: 'POST', body: { homeworkId } });
  },

  extend(homeworkId: string, minutes: number): Promise<{ dueAt: string }> {
    const fake = preview();
    if (fake) return fake.extend(homeworkId, minutes);
    return call('worksheet-extend', { method: 'POST', body: { homeworkId, minutes } });
  },

  async cancel(homeworkId: string): Promise<void> {
    const fake = preview();
    if (fake) return fake.cancel(homeworkId);
    await call('homework-cancel', { method: 'POST', body: { homeworkId } });
  },

  /** Итоги в Excel: сервер собирает файл, браузер его скачивает. false — в превью файла нет */
  async exportXlsx(homeworkId: string): Promise<boolean> {
    const fake = preview();
    if (fake) return fake.exportXlsx(homeworkId);
    const file = await call<{ filename: string; base64: string }>('worksheet-export', {
      params: { homeworkId },
    });
    downloadBase64(
      file.filename,
      file.base64,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    return true;
  },
};
