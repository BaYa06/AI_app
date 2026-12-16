/**
 * Тест с пропусками у ученика (plan/new/test_builder.md, этап 4): типы ответа сервера
 * (api/_handlers/worksheet/student.js) и чистые правила экрана. Проверяет ответы сервер —
 * в телефоне верных ответов нет (studentView).
 */
import { pluralize } from '@/utils';

/** Пропуск в предложении: «пишет» или «выбор» (варианты уже в порядке ученика) */
export type ViewGap =
  | { gap: string; kind: 'write' }
  | { gap: string; kind: 'choice'; options: { i: number; text: string }[] };
export type ViewPart = string | ViewGap;

export interface ViewItem {
  id: string;
  hint?: string;
  parts: ViewPart[];
}
/** «Собери предложение»: мест = slots, плитки уже перемешаны (одинаковые слова — свой id) */
export interface ViewOrderItem {
  id: string;
  kind: 'order';
  prompt?: string;
  slots: number;
  tiles: { id: string; text: string }[];
}
export interface ViewExercise {
  id: string;
  title: string;
  instruction: string;
  items: ViewItem[];
  /** Банк слов (Tests 29): пропуски «пишет» заполняются плитками; экран — Tests 34.
   *  'order' — «Собери предложение» (Tests 30): items — ViewOrderItem; экран — Tests 35 */
  mode?: 'bank' | 'order';
  /** Плитки в порядке ученика; одинаковые слова — разные плитки (свой id) */
  bank?: { id: string; text: string }[];
  /** В банке есть лишние слова — «Есть лишние» */
  hasExtra?: boolean;
}
export interface WorksheetView {
  id: string;
  exercises: ViewExercise[];
}

/** Ответы: «пишет» — текст, «выбор» — исходный номер варианта */
export type WorksheetAnswers = Record<string, string | number>;

export interface WorksheetSession {
  attempt: {
    variant: string;
    startedAt: string;
    deadlineAt: string | null;
    submittedAt: string | null;
    answers: WorksheetAnswers;
    awayCount: number;
    /** Тест закончился из-за выхода из приложения (Tests 28); старый сервер не присылает */
    exitEnded?: boolean;
  };
  test: {
    title: string;
    lang: 'en' | 'de' | null;
    mode: 'homework' | 'live';
    dueAt: string;
    reveal: 'full' | 'score' | 'none';
    exitControl: boolean;
    /** «Выход завершает тест» (Tests 28): на уроке ушёл дольше 3 с — тест сдан */
    exitLock?: boolean;
    gaps: number;
    /** null — тест уже сдан */
    view: WorksheetView | null;
  };
  serverNow: string;
}

export const isViewGap = (p: ViewPart): p is ViewGap => typeof p !== 'string';

/** Ответ worksheet-submit (Tests 18) */
export interface WorksheetSubmitResult {
  submitted: true;
  /** Сервер сдал раньше (время вышло, учитель закончил урок) */
  already: boolean;
  reveal: 'full' | 'score' | 'none';
  /** null — учитель скрыл итоги до срока */
  score: number | null;
  late: boolean;
  diamonds: number;
  /** Можно пройти ещё раз */
  retake: boolean;
}

/** Пропуск по порядку: номер (1…), где стоит, вид */
export interface GapRef {
  gap: ViewGap;
  number: number;
  exercise: number;
  item: number;
  /** «Пишет» в упражнении-банке (Tests 34): заполняется плиткой, без клавиатуры */
  bank: boolean;
}

/** Все пропуски варианта по порядку — нумерация как у учителя (сквозная) */
export function listViewGaps(view: WorksheetView): GapRef[] {
  const out: GapRef[] = [];
  view.exercises.forEach((ex, e) =>
    ex.items.forEach((it, i) =>
      it.parts.forEach((p) => {
        if (isViewGap(p)) {
          const bank = ex.mode === 'bank' && p.kind === 'write';
          out.push({ gap: p, number: out.length + 1, exercise: e, item: i, bank });
        }
      })
    )
  );
  return out;
}

/** Заполнен ли пропуск: пустая строка и пробелы — нет */
export const isFilled = (v: string | number | undefined): boolean =>
  typeof v === 'number' || (typeof v === 'string' && v.trim() !== '');

export function filledCount(view: WorksheetView, answers: WorksheetAnswers): number {
  return listViewGaps(view).filter((g) => isFilled(answers[g.gap.gap])).length;
}

/** Следующий пустой пропуск после gapId (по кругу); все заполнены — null */
export function nextEmptyGap(
  view: WorksheetView,
  answers: WorksheetAnswers,
  gapId: string | null
): GapRef | null {
  const all = listViewGaps(view);
  const from = gapId ? all.findIndex((g) => g.gap.gap === gapId) : -1;
  for (let k = 1; k <= all.length; k++) {
    const g = all[(from + k) % all.length];
    if (g.gap.gap !== gapId && !isFilled(answers[g.gap.gap])) return g;
  }
  return null;
}

// ─── Банк слов (Tests 34, экран 5) ───

/** Плитка банка: свободна или стоит в пропуске usedBy */
export interface BankTile {
  id: string;
  text: string;
  usedBy: string | null;
}

/** Пропуски «пишет» упражнения-банка по порядку */
export function bankGapIds(ex: ViewExercise): string[] {
  if (ex.mode !== 'bank') return [];
  const out: string[] = [];
  for (const it of ex.items) {
    for (const p of it.parts) if (isViewGap(p) && p.kind === 'write') out.push(p.gap);
  }
  return out;
}

/**
 * Какие плитки заняты. Ответ хранится текстом (как у «пишет»), поэтому одинаковые слова
 * раздаём по порядку: первый пропуск с «haben» занимает первую плитку «haben», второй — вторую.
 * Ответ, для которого плитки нет (старый черновик), плитку не занимает.
 */
export function bankTiles(ex: ViewExercise, answers: WorksheetAnswers): BankTile[] {
  const tiles: BankTile[] = (ex.bank ?? []).map((t) => ({ ...t, usedBy: null }));
  for (const gapId of bankGapIds(ex)) {
    const v = answers[gapId];
    if (typeof v !== 'string' || !v) continue;
    const free = tiles.find((t) => t.usedBy === null && t.text === v);
    if (free) free.usedBy = gapId;
  }
  return tiles;
}

/** Следующий пустой пропуск банка после from (по кругу, внутри упражнения); нет — null */
export function nextEmptyBankGap(
  ex: ViewExercise,
  answers: WorksheetAnswers,
  from: string | null
): string | null {
  const ids = bankGapIds(ex);
  const at = from ? ids.indexOf(from) : -1;
  for (let k = 1; k <= ids.length; k++) {
    const id = ids[(at + k) % ids.length];
    if (id !== from && !isFilled(answers[id])) return id;
  }
  return null;
}

/**
 * Нажали свободную плитку: слово встаёт в активный пропуск (или в первый пустой), активным
 * становится следующий пустой. Активный был заполнен — слово заменяется (старое вернётся в банк).
 * null — ставить некуда (все заполнены, активного нет).
 */
export function placeTile(
  ex: ViewExercise,
  answers: WorksheetAnswers,
  active: string | null,
  text: string
): { gapId: string; answers: WorksheetAnswers; next: string | null } | null {
  const ids = bankGapIds(ex);
  const gapId = active && ids.includes(active) ? active : nextEmptyBankGap(ex, answers, null);
  if (!gapId) return null;
  const next = { ...answers, [gapId]: text };
  return { gapId, answers: next, next: nextEmptyBankGap(ex, next, gapId) };
}

/** Подпись пропуска банка для VoiceOver: «Пропуск 3, пустой» / «Пропуск 3: haben» */
export function bankGapLabel(number: number, value: string | number | undefined): string {
  return typeof value === 'string' && value
    ? `Пропуск ${number}: ${value}. Нажми, чтобы вернуть слово`
    : `Пропуск ${number}, пустой`;
}

/** Вставить символ (ä ö ü ß) на место курсора/выделения; → новый текст и позиция курсора */
export function insertAt(
  text: string,
  selection: { start: number; end: number } | null,
  insert: string
): { text: string; cursor: number } {
  const start = Math.max(0, Math.min(selection?.start ?? text.length, text.length));
  const end = Math.max(start, Math.min(selection?.end ?? start, text.length));
  return { text: text.slice(0, start) + insert + text.slice(end), cursor: start + insert.length };
}

/**
 * Ответы при входе: с сервера и неотправленные из телефона. Локальные новее (сервер получает их
 * раз в 5 с), поэтому побеждают; пустая локальная строка — тоже ответ (ученик стёр).
 */
export function mergeAnswers(
  server: WorksheetAnswers,
  local: WorksheetAnswers | undefined
): WorksheetAnswers {
  const out: WorksheetAnswers = { ...server };
  for (const [k, v] of Object.entries(local || {})) {
    if (isFilled(v)) out[k] = v;
    else delete out[k];
  }
  return out;
}

/** Только непустые ответы — так шлём на сервер */
export function compactAnswers(answers: WorksheetAnswers): WorksheetAnswers {
  return Object.fromEntries(Object.entries(answers).filter(([, v]) => isFilled(v)));
}

/** Секунд до конца попытки по серверным часам; null — без ограничения */
export function secondsLeft(
  deadlineAt: string | null,
  now: number,
  offsetMs: number
): number | null {
  if (!deadlineAt) return null;
  return Math.max(0, Math.floor((Date.parse(deadlineAt) - (now + offsetMs)) / 1000));
}

/** Окно «Сдать тест?»: сколько пропусков пустые */
export function submitConfirm(empty: number): { title: string; message: string } {
  if (empty === 0) {
    return {
      title: 'Сдать тест?',
      message: 'Все пропуски заполнены. Исправить после сдачи не получится.',
    };
  }
  return {
    title: `Осталось ${empty} ${pluralize(empty, 'пустой пропуск', 'пустых пропуска', 'пустых пропусков')}`,
    message: 'Пустой пропуск — это ноль баллов. Сдать тест сейчас?',
  };
}

/** Пропуск в разборе (Tests 19): ответ ученика, верный ответ, вердикт */
export interface ReviewGap {
  gap: string;
  number: number;
  given: string | null;
  answer: string;
  verdict: 'correct' | 'half' | 'wrong' | 'none';
  points: number;
}
export interface ReviewItem {
  id: string;
  hint?: string;
  parts: (string | ReviewGap)[];
}
export interface ReviewExercise {
  id: string;
  title: string;
  instruction: string;
  items: ReviewItem[];
}

/** Ответ worksheet-result */
export interface WorksheetResult {
  title: string;
  lang: 'en' | 'de' | null;
  submittedAt: string;
  /** Учитель скрыл итоги до срока */
  hidden: boolean;
  showAt: string | null;
  score: number | null;
  bestScore: number | null;
  points: number | null;
  maxPoints: number | null;
  late: boolean;
  diamonds: number;
  retake: boolean;
  /** Тест закончился из-за выхода из приложения (Tests 28) */
  exitEnded?: boolean;
  /** null — учитель показывает только балл (или итоги скрыты) */
  review: { exercises: ReviewExercise[] } | null;
}

export const isReviewGap = (p: string | ReviewGap): p is ReviewGap => typeof p !== 'string';

/** Разбор: только предложения с ошибками (неверно, полбалла, пусто) */
export function mistakesOnly(exercises: ReviewExercise[]): ReviewExercise[] {
  return exercises
    .map((ex) => ({
      ...ex,
      items: ex.items.filter((it) =>
        it.parts.some((p) => isReviewGap(p) && p.verdict !== 'correct')
      ),
    }))
    .filter((ex) => ex.items.length > 0);
}

/** Счёт разбора: верно / полбалла / неверно / пусто */
export function reviewCounts(exercises: ReviewExercise[]) {
  const out = { correct: 0, half: 0, wrong: 0, none: 0 };
  for (const ex of exercises) {
    for (const it of ex.items) {
      for (const p of it.parts) if (isReviewGap(p)) out[p.verdict]++;
    }
  }
  return out;
}

/** «2,5 из 4» — баллы с половинками через запятую */
export const pointsText = (points: number, max: number) =>
  `${String(points).replace('.', ',')} из ${max}`;
